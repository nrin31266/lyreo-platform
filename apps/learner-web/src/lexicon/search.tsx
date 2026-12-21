import { RiArrowRightLine, RiCloseLine, RiSearchLine } from '@remixicon/react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLearner } from '@/auth/gate';
import { RequestError } from '@/api/request-error';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Entry, Sources } from './entry';
import { recentQueries, type Lookup } from './model';
import type { LexiconSearchResponse } from './types';
import './search.css';

type Props = { onInput?: (term: string) => void; compact?: boolean; initialTerm?: string; target: Lookup; onOpen: (value: Lookup) => void };

export function Search({ onInput, compact, initialTerm = '', target, onOpen }: Props) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const [value, setValue] = useState(initialTerm);
  const term = value.trim();
  const [settled, settle] = useState(term);
  const [composing, compose] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const key = ['learner', me.id, 'dictionary', 'history'];
  const { data: history = [] } = useQuery<string[]>({ queryKey: key, queryFn: skipToken, initialData: [], gcTime: Infinity });
  const searching = term !== settled || composing;
  const valid = term.length > 0 && term.length <= 120;
  const hasEntry = !!(target.entryId || target.headwordId);

  useEffect(() => {
    if (composing) return;
    const timer = window.setTimeout(() => settle(term), 300);
    return () => clearTimeout(timer);
  }, [term, composing]);
  useEffect(() => { if (compact && !hasEntry) input.current?.focus(); }, [compact, hasEntry]);

  const matches = useQuery({
    queryKey: ['learner', me.id, 'lexicon', 'search', term],
    enabled: valid && !searching,
    queryFn: ({ signal }) => api.request<LexiconSearchResponse>(
      '/api/v1/lexicon/search?q=' + encodeURIComponent(term) + '&limit=20', { signal }),
  });
  function run(text: string) {
    setValue(text);
    onInput?.(text);
    settle(text.trim());
    input.current?.focus();
  }
  function remember() {
    client.setQueryData<string[]>(key, old => recentQueries(old ?? [], term));
  }
  const results = matches.data;
  return <div className="dictionary wrap-anywhere" data-compact={!!compact}>
    <div className="lex-grid">
      <div className="min-w-0">
        <form role="search" className="flex gap-2" onSubmit={event => {
          event.preventDefault();
          if (valid && !composing) { settle(term); remember(); }
        }}>
          <Input type="search" ref={input} autoComplete="off" spellCheck={false}
            aria-label={t('dictionary.search')} placeholder={t('dictionary.placeholder')}
            onCompositionStart={() => compose(true)} onCompositionEnd={() => compose(false)}
            onChange={event => { setValue(event.target.value); onInput?.(event.target.value); }} value={value}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' && !composing) {
                event.preventDefault();
                event.currentTarget.form?.parentElement?.querySelector<HTMLButtonElement>('.lex-match')?.focus();
              }
            }} />
          <Button size="icon" aria-label={t('dictionary.searchNow')} disabled={!valid}><RiSearchLine aria-hidden /></Button>
        </form>
        <div className="mt-5 space-y-3">
          {!term ? <>
            {history.length > 0 && <>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <h2 className="font-semibold">{t('dictionary.recent')}</h2>
                <Button variant="ghost" onClick={() => client.setQueryData(key, [])}>{t('dictionary.clear')}</Button>
              </div>
              {history.map(text => <div key={text} className="flex items-center justify-between gap-1">
                <button className="min-h-11 text-left font-medium text-primary" onClick={() => run(text)}>{text}</button>
                <Button variant="ghost" size="icon" aria-label={t('dictionary.remove', { term: text })}
                  onClick={() => client.setQueryData(key, history.filter(item => item !== text))}><RiCloseLine aria-hidden /></Button>
              </div>)}
            </>}
            <h2 className="font-semibold">{t('dictionary.try')}</h2>
            <div className="flex flex-wrap gap-2">
              {['bank', 'break the ice', 'itinerary', 'reimburse'].map(text =>
                <Button key={text} variant="outline" lang="en" onClick={() => run(text)}>{text}</Button>)}
            </div>
          </> : !valid ? <p role="alert">{t('dictionary.invalid')}</p>
            : searching || matches.isPending ? <p role="status">{t('dictionary.loading')}</p>
            : matches.isError ? <RequestError error={matches.error} retry={() => void matches.refetch()} />
            : results && <>
              <p role="status" className="text-sm text-muted">{results.results.length ?
                t('dictionary.results', { count: results.results.length }) : t('dictionary.none', { term })}</p>
              <div className="lex-results" data-scroll-key={compact ? 'inline-results' : 'matches'}>
                {results.results.map(hit => <button type="button" className="lex-match" key={hit.entryId}
                  data-focus-key={'hit-' + hit.entryId} aria-current={target.entryId === hit.entryId}
                  onClick={() => {
                    remember();
                    onOpen({ entryId: hit.entryId, term, context: term === target.term ? target.context : undefined });
                  }}>
                  <span className="min-w-0 space-y-1">
                    <strong className="block text-lg" lang="en">{hit.headword}</strong>
                    <span className="block text-sm">{[t(`dictionary.type.${hit.entryType}`), ...hit.partsOfSpeech].join(' · ')}</span>
                    <span className="block text-sm">{t(`dictionary.match.${hit.matchType}`)} · <b>{hit.matchedText}</b></span>
                  </span><RiArrowRightLine size={18} className="shrink-0" aria-hidden />
                </button>)}
              </div>
              {results.hasMore && <p>{t('dictionary.more')}</p>}
              {(results.sourceMetadataJson || results.licenseText) && <Sources data={results} />}
            </>}
        </div>
      </div>
      {hasEntry ? <Entry key={[target.entryId, target.headwordId, target.senseId, target.mode].join(':')} target={target} />
        : !compact && <div className="lex-invite">
          <RiSearchLine size={36} aria-hidden className="text-primary" />
          <h2 className="text-xl font-bold">{t('dictionary.ready')}</h2>
          <p className="text-muted">{t('dictionary.select')}</p>
        </div>}
    </div>
  </div>;
}
