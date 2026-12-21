import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { useLearner } from '@/auth/gate';
import { RequestError } from '@/api/request-error';
import { HttpError } from '@/api/client';
import { Button } from '@/components/ui/button';
import { useLookup } from '@/lexicon/layer';

const kinds = ['NOTE', 'READING', 'JOURNAL', 'EMAIL', 'TRANSLATION', 'RETELL'] as const;
type Draft = { kind: typeof kinds[number]; title: string; folder: string; tags: string; source: string; body: string };
type Revision = { id: string; version: number; draft: Draft; savedAt: string };
const path = '/api/v1/vocabulary/notebook';
const field = 'block min-h-11 w-full rounded-lg border border-border bg-surface p-2';

function fresh(source = ''): Revision {
  return { id: crypto.randomUUID(), version: 0, savedAt: '', draft: { kind: 'NOTE', title: '', folder: '', tags: '', source, body: '' } };
}

export function Component() {
  const location = useLocation();
  const { me } = useLearner();
  const source = location.state?.source;
  return <Notebook key={me.id + location.key} source={typeof source === 'string' && /^\/(lessons\/|dictionary\?|grammar\?|toeic\?)/.test(source) ? source : ''} />;
}

function Notebook({ source }: { source: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [search, filter] = useState('');
  const [page, paginate] = useState(0);
  const [historyPage, browse] = useState(0);
  const [base, select] = useState(() => fresh(source));
  const [draft, edit] = useState(base.draft);
  const [preview, compare] = useState<Revision>();
  const key = ['learner', me.id, 'notebook'];
  const notes = useQuery({
    queryKey: [...key, 'list', search, page], gcTime: 0,
    queryFn: ({ signal }) => api.request<Revision[]>(path + '?' + new URLSearchParams({ search, page: String(page) }), { signal }),
  });
  const history = useQuery({
    queryKey: [...key, 'history', base.id, historyPage], enabled: base.version > 0, gcTime: 0,
    queryFn: ({ signal }) => api.request<Revision[]>(path + '?entry=' + base.id + '&page=' + historyPage, { signal }),
  });
  const save = useMutation({
    retry: false,
    mutationFn: (revision: Revision) => api.request<void>(path + '/' + revision.id, {
      method: 'PUT', body: JSON.stringify({ ...revision.draft, expectedVersion: revision.version }),
    }),
    onSuccess: (_, revision) => {
      select({ ...revision, version: revision.version + 1 });
      browse(0);
      void cache.invalidateQueries({ queryKey: key });
    },
    onError: () => { void cache.invalidateQueries({ queryKey: key }); },
  });
  const dirty = draft !== base.draft;
  const valid = dirty && !!draft.title.trim() && !!draft.body.trim();
  const { mutate, isPending, isError } = save;
  useEffect(() => {
    if (!valid || isPending || isError) return;
    const timer = setTimeout(() => mutate({ ...base, draft }), 1500);
    return () => clearTimeout(timer);
  }, [base, draft, mutate, valid, isPending, isError]);

  function open(note: Revision) {
    if (isPending || (dirty && !window.confirm(t('notebook.discard')))) return;
    save.reset();
    select(note);
    edit(note.draft);
    compare(undefined);
    browse(0);
  }
  const conflict = save.error instanceof HttpError && save.error.status === 409;
  function pages(index: number, set: (next: number) => void, count = 0) {
    return <div className="flex gap-2">
      <Button variant="outline" disabled={!index} onClick={() => set(index - 1)}>{t('notebook.prev')}</Button>
      <Button variant="outline" disabled={count < 20} onClick={() => set(index + 1)}>{t('notebook.next')}</Button>
    </div>;
  }
  return <main className="mx-auto max-w-5xl space-y-5 p-6">
    <header className="flex flex-wrap justify-between"><h1>{t('notebook.title')}</h1>
      <Button disabled={isPending} onClick={() => open(fresh())}>{t('notebook.new')}</Button>
    </header>
    <div className="grid gap-5 md:grid-cols-[1fr_2fr]">
      <section className="min-w-0 space-y-2">
        <input className={field} type="search" aria-label={t('notebook.search')} placeholder={t('notebook.search')}
          maxLength={120} value={search} onChange={e => { filter(e.target.value); paginate(0); }} />
        {notes.error ? <RequestError error={notes.error} retry={() => void notes.refetch()} /> :
          notes.isPending ? <p role="status">{t('notebook.loading')}</p> : !notes.data.length && <p>{t('notebook.empty')}</p>}
        {notes.data?.map(note => <button disabled={isPending} aria-pressed={base.id === note.id}
          className="block w-full rounded-xl border border-border p-4 text-left wrap-anywhere aria-pressed:border-primary"
          key={note.id} onClick={() => open(note)}>
          <strong>{note.draft.title}</strong><p className="text-sm text-muted">{note.draft.folder} · {t(`notebook.${note.draft.kind}` as const)}</p>
          <p>{note.draft.tags}</p>
        </button>)}
        {pages(page, paginate, notes.data?.length)}
      </section>
      <section className="min-w-0 space-y-3">
        {draft.source && <Link className="underline" to={draft.source}>{t('notebook.source')}</Link>}
        <label className="block">{t('notebook.kind')}
          <select className={field} value={draft.kind} onChange={e => edit({ ...draft, kind: e.target.value as Draft['kind'] })}>
            {kinds.map(kind => <option key={kind} value={kind}>{t(`notebook.${kind}` as const)}</option>)}
          </select>
        </label>
        {(['title', 'folder', 'tags'] as const).map(name => <label key={name} className="block">
          {name === 'title' ? t('notebook.titleField') : name === 'folder' ? t('notebook.folder') : t('notebook.tags')}
          <input className={field} maxLength={{ title: 160, folder: 80, tags: 300 }[name]} value={draft[name]}
            onChange={e => edit({ ...draft, [name]: e.target.value })} />
        </label>)}
        <label className="block">{t('notebook.body')}
          <textarea className={field + ' min-h-56'} maxLength={20000} value={draft.body} onChange={e => edit({ ...draft, body: e.target.value })} />
        </label>
        <Button disabled={!valid || isPending || conflict} onClick={() => mutate({ ...base, draft })}>{t('notebook.save')}</Button>
        <span role="status" className="ml-2">{isPending ? t('notebook.saving') : dirty ? t('notebook.dirty') : base.version ? t('notebook.saved') : ''}</span>
        {conflict ? <div role="alert"><p>{t('notebook.conflict')}</p>
          <Button onClick={() => mutate({ ...fresh(), draft })}>{t('notebook.copy')}</Button></div> :
          save.error && <RequestError error={save.error} />}
        {draft.body && <Reader key={base.id} draft={draft} />}
        {history.error && <RequestError error={history.error} retry={() => void history.refetch()} />}
        {base.version > 0 && <details>
          <summary className="cursor-pointer font-semibold">{t('notebook.history')} · {base.version}</summary>
          {history.data?.map(old => <button key={old.version} className="block min-h-11 underline" onClick={() => compare(old)}>
            #{old.version} · {new Date(old.savedAt).toLocaleString()}</button>)}
          {pages(historyPage, browse, history.data?.length)}
          {preview && <article className="space-y-2 wrap-anywhere">
            <strong>#{preview.version} · {preview.draft.title}</strong>
            <div className="grid gap-4 whitespace-pre-wrap md:grid-cols-2"><p>{preview.draft.body}</p><p>{draft.body}</p></div>
            <Button disabled={isPending || conflict || dirty || preview.version === base.version}
              onClick={() => mutate({ ...base, draft: preview.draft }, { onSuccess: () => edit(preview.draft) })}>
              {t('notebook.restore')}</Button>
          </article>}
        </details>}
      </section>
    </div>
  </main>;
}

function Reader({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const lookup = useLookup();
  const [start, time] = useState<number>();
  const [speed, result] = useState<number>();
  const [known, mark] = useState<string[]>([]);
  const [word, pick] = useState('');
  const words = draft.body.split(/([\p{L}’'-]+)/u);
  return <section className="space-y-3">
    {draft.kind === 'READING' && <Button variant="outline" onClick={() => {
      if (!start) { time(Date.now()); result(undefined); }
      else { result(Math.round(Math.floor(words.length / 2) * 60000 / Math.max(1000, Date.now() - start))); time(undefined); }
    }}>{start ? t('notebook.stop') : t('notebook.start')}</Button>}
    {speed !== undefined && <p>{speed} {t('notebook.speed')} · {t('notebook.check')}</p>}
    <p className="whitespace-pre-wrap wrap-anywhere">{words.map((part, i) => i % 2 ?
      <button key={i} className={known.includes(part.toLowerCase()) ? 'bg-primary/20' : 'hover:underline'}
        onClick={() => pick(part)}>{part}</button> : part)}</p>
    {word && <div className="flex flex-wrap items-center gap-2"><strong>{word}</strong>
      <Button onClick={() => lookup({ term: word })}>{t('notebook.lookup')}</Button>
      <Button variant="outline" onClick={() => mark([...known, word.toLowerCase()])}>{t('notebook.known')}</Button>
    </div>}
  </section>;
}
