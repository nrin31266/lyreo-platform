import { RiBookmarkFill, RiBookmarkLine, RiAddLine } from '@remixicon/react';
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { uuid } from '../catalog';
import { getPersonalLibrary, isPersonalPending, type PersonalLessonEntry } from '../personal-api';
import { Editor, OrganizationError, useOrganization, type Organization } from './organization';

type Action = { busy: boolean; error?: unknown; target?: boolean };
const path = '/api/v1/lessons/mine';
const key = (id: string) => ['learner', id, 'lessons', 'mine'] as const;

function useLibrary(watch = false) {
  const { api, me } = useLearner();
  return useQuery({
    queryKey: key(me.id),
    enabled: !api.signal.aborted,
    queryFn: ({ signal }) => getPersonalLibrary(api, '', signal),
    retry: false,
    staleTime: watch ? 0 : 15_000,
    refetchOnMount: watch ? 'always' : true,
    refetchInterval: query => watch && query.state.status === 'success' &&
      query.state.data?.items.some(isPersonalPending) ? 5_000 : false,
  });
}

export function SaveLesson({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation();
  const { api, me } = useLearner();
  const client = useQueryClient();
  const library = useLibrary();
  const actionKey = ['learner', me.id, 'lessons', 'save', lessonId];
  const { data: action } = useQuery<Action>({ queryKey: actionKey, queryFn: skipToken });
  const entry = library.data?.items.find(item => item.id === lessonId);
  if (!uuid.test(lessonId) || entry?.origin === 'CREATED') return null;
  if (library.isError) return <RequestError error={library.error} retry={() => void library.refetch()} />;
  if (library.isPending) return <Button type="button" variant="ghost" disabled>{t('shelf.loading')}</Button>;
  const saved = !!entry?.saved;

  async function toggle() {
    // Preview and catalog can issue the same intent before either button re-renders.
    if (client.getQueryData<Action>(actionKey)?.busy || client.getQueryData(key(me.id)) !== library.data) return;
    client.setQueryData<Action>(actionKey, { busy: true });
    let error: unknown;
    try {
      const url = path + '/' + lessonId + '/save';
      // Core returns an empty 200 for DELETE.
      if (saved) await api.binary(url, { method: 'DELETE' });
      else await api.request(url, { method: 'POST' });
    } catch (failure) {
      error = failure;
    }
    if (api.signal.aborted) return;
    // A lost response can still mean the change committed.
    await client.invalidateQueries({ queryKey: key(me.id), refetchType: 'all' });
    if (!api.signal.aborted) client.setQueryData<Action>(actionKey, { busy: false, error, target: !saved });
  }

  const Icon = saved ? RiBookmarkFill : RiBookmarkLine;
  return <div className="min-w-0 max-w-full">
    <Button type="button" variant="outline" disabled={action?.busy} aria-busy={!!action?.busy} onClick={toggle}>
      <Icon aria-hidden />{t(saved ? 'shelf.remove' : 'shelf.save')}
    </Button>
    {!!action?.error && action.target !== saved && <RequestError error={action.error} retry={toggle} />}
  </div>;
}

const statuses = ['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED'] as const;

export function Shelf() {
  const { t } = useTranslation();
  const library = useLibrary(true);
  const navigate = useNavigate();
  const entries = library.data?.items.filter(item => uuid.test(item.id) &&
    (item.origin === 'CREATED' || (item.saved && item.origin === 'SAVED'))) ?? [];
  return <section className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{t('shelf.heading')}</h2>
      <Button onClick={() => navigate('/lessons/create')}><RiAddLine aria-hidden />{t('personal.create')}</Button>
    </div>
    {library.isPending ? <p role="status">{t('shelf.loading')}</p>
      : library.isError ? <RequestError error={library.error} retry={() => void library.refetch()} />
      : entries.length ? <Contents entries={entries} />
      : <p className="text-muted">{t('shelf.empty')}</p>}
  </section>;
}

const selectClass = 'min-h-11 min-w-0 w-full truncate rounded-xl border border-input bg-surface px-3';
const emptyFilters = { folder: '', tags: '', playlists: '' };

function Contents({ entries }: { entries: PersonalLessonEntry[] }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState<{ id: string; snapshot: Organization }>();
  const organization = useOrganization(() => setEditing(undefined));
  const { query, save, busy, conflict } = organization;
  const data = query.data;
  const [filters, setFilters] = useState(emptyFilters);
  const [alphabetical, setAlphabetical] = useState(false);
  const [params, setParams] = useSearchParams();
  const search = params.get('savedQ')?.slice(0, 200) ?? '';
  const status = statuses.find(value => value === params.get('savedProgress')) ?? '';
  function filter(term: string, progress: string) {
    const next = new URLSearchParams(params);
    if (term) next.set('savedQ', term);
    else next.delete('savedQ');
    if (progress) next.set('savedProgress', progress);
    else next.delete('savedProgress');
    setParams(next, { replace: true, preventScrollReset: true });
  }

  const visibleIds = new Set(entries.map(item => item.id));
  const placements = data?.items.filter(item => visibleIds.has(item.lessonId)) ?? [];
  const byId = new Map(placements.map((item, index) => [item.lessonId, { ...item, index }]));
  const fields = (['folder', 'tags', 'playlists'] as const).map(field => {
    const options = [...new Set(placements.flatMap(item => item[field]).filter(Boolean))].sort();
    return { field, options, value: options.includes(filters[field]) ? filters[field] : '' };
  });
  const playlist = fields.find(item => item.field === 'playlists')?.value;
  const term = search.trim().toLowerCase();
  const matches = entries.filter(item => {
    const placement = byId.get(item.id);
    return (!status || item.progressSummary?.status === status) &&
      fields.every(({ field, value }) => !value || (field === 'folder'
        ? placement?.folder === value : placement?.[field].includes(value))) &&
      (!term || [item.title, item.channelTitle, item.cefr].some(value => value?.toLowerCase().includes(term)));
  });
  if (alphabetical) matches.sort((a, b) => a.title.localeCompare(b.title, i18n.language));
  else if (playlist) matches.sort((a, b) => byId.get(a.id)!.index - byId.get(b.id)!.index);

  function move(id: string, otherId: string) {
    if (!data) return;
    const items = data.items.slice();
    const i = items.findIndex(item => item.lessonId === id);
    const j = items.findIndex(item => item.lessonId === otherId);
    [items[i], items[j]] = [items[j], items[i]];
    void save({ revision: data.revision, items });
  }

  const privateEntries = matches.filter(item => item.origin === 'CREATED');
  const saved = matches.filter(item => item.origin === 'SAVED');
  const disabled = busy || conflict || query.isError;

  function list(items: PersonalLessonEntry[]) {
    return <ol className="divide-y divide-border">
      {items.map((item, index) => {
        const ready = item.state === 'READY';
        const manage = '/lessons/personal/' + item.id;
        const placement = byId.get(item.id);
        const open = editing?.id === item.id;
        return <li key={item.id} className="flex flex-wrap items-center gap-3 py-4">
          <div className="min-w-0 flex-1 basis-48 wrap-anywhere">
            <Link className="font-semibold text-primary hover:underline" data-focus-key={'lesson-' + item.id}
              state={{ fromCatalog: true }} to={ready ? '/lessons/' + item.id : manage}>{item.title}</Link>
            <p className="text-sm text-muted">{[item.channelTitle, item.cefr !== 'UNKNOWN' && item.cefr,
              ready ? t(`shelf.${item.progressSummary?.status ?? 'NOT_STARTED'}`) : t(`progress.${item.state}`)
            ].filter(Boolean).join(' · ')}</p>
            {placement && <p className="text-sm">{[
              placement.folder, ...placement.playlists.map(name => '♫ ' + name), ...placement.tags.map(name => '#' + name)
            ].filter(Boolean).join(' · ')}</p>}
          </div>
          {playlist && !alphabetical && <div className="flex gap-1">
            <Button variant="outline" disabled={disabled || !index}
              onClick={() => move(item.id, items[index - 1].id)}>{t('shelf.up')}</Button>
            <Button variant="outline" disabled={disabled || index === items.length - 1}
              onClick={() => move(item.id, items[index + 1].id)}>{t('shelf.down')}</Button>
          </div>}
          {data && <Button variant="ghost" aria-expanded={open} disabled={disabled}
            onClick={() => setEditing(open ? undefined : { id: item.id, snapshot: data })}>{t('shelf.organize')}</Button>}
          {item.origin === 'SAVED' ? <SaveLesson lessonId={item.id} />
            : ready && <Button variant="outline" asChild><Link to={manage}>{t('shelf.manage')}</Link></Button>}
          {open && <Editor lessonId={item.id} snapshot={editing.snapshot} disabled={disabled}
            close={() => setEditing(undefined)} save={save} />}
        </li>;
      })}
    </ol>;
  }

  return <>
    <div className="flex flex-wrap items-end gap-3">
      <label className="min-w-0 flex-1 basis-48 space-y-1 text-sm">{t('shelf.search')}
        <Input type="search" maxLength={200} value={search} onChange={event => filter(event.target.value, status)} />
      </label>
      <label className="grid min-w-0 gap-1 text-sm">{t('shelf.progress')}
        <select className={selectClass} value={status} onChange={event => filter(search, event.target.value)}>
          <option value="">{t('shelf.all')}</option>
          {statuses.map(value => <option key={value} value={value}>{t(`shelf.${value}`)}</option>)}
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-sm">{t('shelf.sort')}
        <select className={selectClass} value={alphabetical ? 'title' : 'default'}
          onChange={event => setAlphabetical(event.target.value === 'title')}>
          <option value="default">{t(playlist ? 'shelf.playlistOrder' : 'shelf.defaultOrder')}</option>
          <option value="title">{t('shelf.byTitle')}</option>
        </select>
      </label>
      {fields.map(({ field, options, value }) => options.length > 0 && <label key={field} className="grid min-w-0 flex-1 basis-32 gap-1 text-sm">
        {t(`shelf.${field}`)}
        <select className={selectClass} value={value}
          onChange={event => setFilters({ ...filters, [field]: event.target.value })}>
          <option value="">{t('shelf.any')}</option>
          {options.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>)}
      {(search || status || fields.some(item => item.value)) && <Button variant="ghost"
        onClick={() => { filter('', ''); setFilters(emptyFilters); }}>{t('shelf.clear')}</Button>}
    </div>
    <OrganizationError organization={organization} />
    {!matches.length && <p role="status">{t('shelf.none')}</p>}
    {playlist ? <>
      <h3 className="font-semibold wrap-anywhere">{playlist}</h3>
      <p className="text-sm text-muted">{t('shelf.sharedOrder')}</p>
      {list(matches)}
    </> : <>
      {privateEntries.length > 0 && <section>
        <h3 className="font-semibold">{t('shelf.private')}</h3>
        {list(privateEntries)}
      </section>}
      <section>
        <h3 className="font-semibold">{t('shelf.title')}</h3>
        {list(saved)}
        {!entries.some(item => item.origin === 'SAVED') && <p className="text-muted">{t('shelf.empty')}</p>}
      </section>
    </>}
  </>;
}
