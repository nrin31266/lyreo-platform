import { RiBookmarkLine, RiCheckLine } from '@remixicon/react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import type { LexiconEntry, LexiconSense } from '@/lexicon/types';
import { endpoint, readCards, saveInput, type Cards, type Context } from './saved';

const Status = createContext<{ cards?: Cards; queryKey: readonly unknown[] } | null>(null);

export function SavedSenses({ entry, children }: { entry: LexiconEntry; children: ReactNode }) {
  const { t } = useTranslation();
  const { api, me } = useLearner();
  const ids = [...new Set(entry.senses.map(sense => sense.id))].sort();
  const queryKey = ['learner', me.id, 'vocabulary', 'saved-items', 'status', entry.id, ids];
  const query = useQuery({
    queryKey,
    enabled: ids.length > 0,
    retry: false,
    queryFn: ({ signal }) => readCards(api, ids, signal),
  });
  return (
    <Status.Provider value={{ cards: query.isError ? undefined : query.data, queryKey }}>
      {ids.length > 0 && query.isPending && <p role="status" className="text-sm text-muted">{t('saveWord.checking')}</p>}
      {query.isError && <div className="space-y-1">
        <p>{t('saveWord.unknown')}</p>
        <RequestError error={query.error} retry={() => void query.refetch()} />
      </div>}
      {children}
    </Status.Provider>
  );
}

type Intent = { body: string; key: string };
type Change = { busy?: boolean; error?: unknown; retry?: Intent; removed?: boolean; previous?: string | null };
type Receipt = { learnerId: string; id: string; dedupKey: string };

export function SaveSense({ entry, sense, context }: {
  entry: LexiconEntry; sense: LexiconSense; context?: Context;
}) {
  const { t } = useTranslation();
  const { api, me } = useLearner();
  const client = useQueryClient();
  const description = useId();
  const action = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [collections, setCollections] = useState<Array<{ id: string; name: string }>>([]);
  const [collectionId, setCollectionId] = useState('');
  const status = useContext(Status);
  const prefix = ['learner', me.id, 'vocabulary'] as const;
  const batch = [...prefix, 'saved-items', 'status'];
  const key = [...prefix, 'sense-action', sense.id] as const;
  // A pinned comparison and the original definition share one lock and retry intent.
  const { data: change } = useQuery<Change>({ queryKey: key, queryFn: skipToken });
  const cardId = status?.cards?.get(sense.id);
  const input = saveInput(entry, sense, context);
  const saved = Boolean(cardId);
  const tooLong = !saved && !input;
  const busy = change?.busy;
  const error = change?.previous === cardId ? change?.error : undefined;
  const denied = error instanceof HttpError && error.status === 403;
  const disabled = cardId === undefined || tooLong || busy;
  const label = busy ? (saved ? 'removing' : 'saving') : saved ? 'saved' : 'save';

  useEffect(() => {
    if (busy || !restore.current) return;
    restore.current = false;
    if (document.activeElement === document.body) action.current?.focus({ preventScroll: true });
  }, [busy, cardId]);

  function refreshRelated() {
    void client.invalidateQueries({ queryKey: [...prefix, 'saved-items'] });
    void client.invalidateQueries({ queryKey: [...prefix, 'collections'] });
    void client.invalidateQueries({ queryKey: [...prefix, 'due'] });
    void client.invalidateQueries({ queryKey: ['learner', me.id, 'entitlements'] });
  }

  async function commit(selectedCollectionId = collectionId) {
    const latest = client.getQueryData<Change>(key);
    if (disabled || latest?.busy || api.signal.aborted || !status) return;
    // A second click can arrive after the cache update but before React renders the new button.
    if (client.getQueryData<Cards>(status.queryKey)?.get(sense.id) !== cardId) return;
    const body = JSON.stringify(selectedCollectionId ? { ...input, collectionIds: [selectedCollectionId] } : input);
    const intent = latest?.retry?.body === body ? latest.retry : { body, key: crypto.randomUUID() };
    restore.current = document.activeElement === action.current || !!document.activeElement?.closest('[role=dialog]');
    client.setQueryData<Change>(key, { busy: true });
    try {
      let next: string | null = null;
      if (cardId) {
        await api.request<void>('/api/v1/vocabulary/cards/' + encodeURIComponent(cardId), { method: 'DELETE' });
      } else {
        const receipt = await api.request<Receipt>(endpoint, {
          method: 'POST', body, idempotencyKey: intent.key,
        });
        if (typeof receipt?.id !== 'string' || !receipt.id.trim() || receipt.learnerId !== me.id || receipt.dedupKey !== 'LEXICON_SENSE:' + sense.id) {
          throw new HttpError(502, 'INVALID_RESPONSE');
        }
        next = receipt.id;
      }
      if (api.signal.aborted) return;
      await client.cancelQueries({ queryKey: batch });
      if (api.signal.aborted) return;
      client.setQueriesData<Cards>({ queryKey: batch }, previous =>
        previous?.has(sense.id) ? new Map(previous).set(sense.id, next) : previous);
      client.setQueryData<Change>(key, { removed: !!cardId });
      refreshRelated();
    } catch (failure) {
      if (api.signal.aborted) return;
      const code = failure instanceof HttpError ? failure.status : 0;
      const uncertain = code === 0 || code >= 500 || code === 408 || code === 200;
      // A dropped acknowledgement may mean Core has already committed. Re-read before retry.
      if (uncertain || code === 409 || code === 404) {
        await client.invalidateQueries({ queryKey: batch });
        if (api.signal.aborted) return;
        const result = client.getQueryState<Cards>(status.queryKey);
        if (result?.status === 'success' && result.data?.has(sense.id) && Boolean(result.data.get(sense.id)) !== saved) {
          client.setQueryData<Change>(key, { removed: saved });
          refreshRelated();
          return;
        }
      }
      if (code === 403) void client.invalidateQueries({ queryKey: ['learner', me.id, 'entitlements'] });
      client.setQueryData<Change>(key, {
        previous: cardId, error: failure, retry: !saved && (uncertain || code === 429) ? intent : undefined,
      });
    }
  }

  const definition = sense.translationVi || sense.definitionEn;
  return (
    <div className="min-w-0 space-y-2 text-sm wrap-anywhere">
      <span className="sr-only" id={description}>{entry.canonicalForm} · {sense.partOfSpeech} · {definition}</span>
      {cardId === null && (
        <div className="flex flex-wrap gap-2">
        <Button ref={action} type="button" variant="outline" aria-pressed={false} disabled={disabled}
          aria-busy={!!busy} aria-describedby={description} onClick={event => { if (event.detail < 2) void commit(); }}>
          <RiBookmarkLine aria-hidden />{t(`saveWord.${label}`)}
        </Button>
        <Button type="button" variant="ghost" disabled={disabled} onClick={() => { setPickerOpen(value => !value); if (!collections.length) void api.request<Array<{ id: string; name: string }>>('/api/v1/vocabulary/collections').then(setCollections); }}>{t('saveWord.chooseCollection')}</Button>
        {pickerOpen && <select aria-label={t('saveWord.collection')} value={collectionId} onChange={event => setCollectionId(event.target.value)}><option value="">{t('saveWord.noCollection')}</option>{collections.map(collection => <option key={collection.id} value={collection.id}>{collection.name}</option>)}</select>}
        </div>
      )}
      {cardId && <Dialog key={cardId}>
        <DialogTrigger asChild>
          <Button ref={action} type="button" variant="secondary" disabled={disabled}
            aria-pressed aria-busy={!!busy} aria-describedby={description}
            onClick={event => { if (event.detail > 1) event.preventDefault(); }}>
            <RiCheckLine aria-hidden />{t(`saveWord.${label}`)}
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{t('saveWord.confirm')}</DialogTitle>
          <DialogDescription>{t('saveWord.detail')}</DialogDescription>
          <p className="wrap-anywhere">{entry.canonicalForm} · {sense.partOfSpeech} · {definition}</p>
          <DialogFooter>
            <DialogClose asChild><Button type="button" variant="outline">{t('saveWord.cancel')}</Button></DialogClose>
            <DialogClose asChild><Button type="button" variant="destructive"
              onClick={() => void commit()}>{t('saveWord.remove')}</Button></DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>}
      {tooLong && <p>{t('saveWord.long')}</p>}
      {change?.removed && cardId === null && <p role="status">{t('saveWord.removed')}</p>}
      {!!error && <>
        <RequestError error={error} retry={change?.retry && cardId === null ? () => void commit() : undefined} />
        {denied && <>
          {error.limit != null && <p>{t('saveWord.capacity', { limit: error.limit })}</p>}
          <Link to="/account/entitlements" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
            {t('saveWord.limits')}
          </Link>
        </>}
      </>}
    </div>
  );
}
