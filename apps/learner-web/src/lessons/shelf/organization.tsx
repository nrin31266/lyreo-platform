import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type Placement = { lessonId: string; folder: string; tags: string[]; playlists: string[] };
export type Organization = { revision: number; items: Placement[] };
const path = '/api/v1/lessons/mine/organization';

export function useOrganization(closeEditor: () => void) {
  const { api, me } = useLearner();
  const client = useQueryClient();
  const queryKey = ['learner', me.id, 'lessons', 'mine', 'organization'];
  const query = useQuery({
    queryKey, enabled: !api.signal.aborted, retry: false,
    queryFn: ({ signal }) => api.request<Organization>(path, { signal }),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const conflict = error instanceof HttpError && error.status === 409;

  async function save(change: Organization) {
    if (busy || conflict || api.signal.aborted) return false;
    setBusy(true);
    setError(undefined);
    try {
      const updated = await api.request<Organization>(path, { method: 'PUT', body: JSON.stringify(change) });
      await client.cancelQueries({ queryKey });
      if (api.signal.aborted) return false;
      client.setQueryData(queryKey, updated);
      return true;
    } catch (failure) {
      setError(failure);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setBusy(true);
    closeEditor();
    await client.invalidateQueries({ queryKey: ['learner', me.id, 'lessons', 'mine'], exact: true });
    const result = await query.refetch();
    if (result.isSuccess) setError(undefined);
    setBusy(false);
  }

  return { query, save, busy, error, conflict, refresh };
}

export function OrganizationError({ organization }: { organization: ReturnType<typeof useOrganization> }) {
  const { t } = useTranslation();
  const { error, query, conflict, busy, refresh } = organization;
  if (query.isError) return <RequestError error={query.error} retry={refresh} />;
  if (conflict) return <div role="alert" className="space-y-2">
    <p>{t('shelf.conflict')}</p>
    <Button variant="outline" disabled={busy} onClick={refresh}>{t('shelf.refresh')}</Button>
  </div>;
  return error ? <RequestError error={error} /> : null;
}

function names(value: string) {
  return [...new Set(value.split('\n').map(name => name.trim()).filter(Boolean))];
}

type EditorProps = {
  lessonId: string;
  snapshot: Organization;
  disabled: boolean;
  save: (change: Organization) => Promise<boolean>;
  close: () => void;
};

export function Editor({ lessonId, snapshot, disabled, save, close }: EditorProps) {
  const { t } = useTranslation();
  const [invalid, setInvalid] = useState(false);
  const current = snapshot.items.find(item => item.lessonId === lessonId);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const folder = String(form.get('folder')).trim();
    const tags = names(String(form.get('tags')));
    const playlists = names(String(form.get('playlists')));
    if (tags.length > 20 || playlists.length > 20 || [...tags, ...playlists].some(name => name.length > 60)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    const next = { lessonId, folder, tags, playlists };
    const items = snapshot.items.slice();
    const index = current ? items.indexOf(current) : items.length;
    if (folder || tags.length || playlists.length) items[index] = next;
    else items.splice(index, 1);
    if (await save({ revision: snapshot.revision, items })) close();
  }

  return <form className="w-full space-y-3 rounded-xl bg-muted-surface p-4 text-sm" onSubmit={submit}>
    <label className="block space-y-1">{t('shelf.folder')}
      <Input name="folder" maxLength={60} defaultValue={current?.folder} />
    </label>
    <p className="text-muted" role={invalid ? 'alert' : undefined}>{t('shelf.names')}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {(['tags', 'playlists'] as const).map(field => <label key={field} className="grid min-w-0 gap-1">
        {t(`shelf.${field}`)}
        <textarea className="min-w-0 rounded-xl border border-input bg-surface p-3" name={field}
          rows={2} defaultValue={current?.[field].join('\n')} />
      </label>)}
    </div>
    <div className="flex flex-wrap gap-2">
      <Button disabled={disabled}>{t('shelf.apply')}</Button>
      <Button variant="ghost" type="button" onClick={close}>{t('shelf.cancel')}</Button>
    </div>
  </form>;
}
