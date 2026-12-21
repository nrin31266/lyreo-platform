import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLearner } from '@/auth/gate';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';

type Announcement = {
  id: string; title: string; body: string; publishedAt: string; read: boolean;
  actionRoute?: string | null; category: string;
};
type Feed = { items: Announcement[]; unreadCount: number; hasMore: boolean };
const base = '/api/v1/notifications';

export function destination(item: Pick<Announcement, 'actionRoute' | 'category'>) {
  const route = item.actionRoute;
  if (route) {
    if (/^\/(?:feedback|lessons\/personal)\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(route) ||
        /^\/lessons\/[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\?mode=WATCH$/i.test(route)) return route;
    return null;
  }
  switch (item.category) {
    case 'REWARD': return '/rewards';
    case 'PROMO': return '/account/entitlements';
    case 'STUDY_REMINDER': return '/lessons';
    default: return null;
  }
}

export function Component() {
  const { me, api } = useLearner();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const page = Math.max(0, Math.min(100000, Math.floor(Number(params.get('page')) || 0)));
  const unread = params.get('unread') === 'true';
  const prefix = ['learner', me.id, 'notifications'];
  const query = useQuery({
    queryKey: [...prefix, page, unread], gcTime: 0,
    queryFn: ({ signal }) => api.request<Feed>(base + '?size=20&page=' + page + '&unreadOnly=' + unread, { signal }),
  });
  const client = useQueryClient();
  const read = useMutation({
    mutationFn: async (item: Announcement | null) => {
      if (!item?.read) await api.request<void>(base + (item ? '/' + encodeURIComponent(item.id) + '/read' : '/read-all'), { method: 'POST' });
      return item ? destination(item) : null;
    },
    onSuccess: target => {
      if (api.signal.aborted) return;
      void client.invalidateQueries({ queryKey: prefix });
      if (target) void navigate(target);
    },
  });
  function show(next: number, only = unread) {
    void setParams({ page: String(next), unread: String(only) });
  }
  return <section className="mx-auto max-w-3xl space-y-5 p-5">
    <title>{t('inbox.title')}</title><h1>{t('inbox.title')}</h1>
    <div className="flex flex-wrap items-center gap-3">
      <label><input type="checkbox" checked={unread} onChange={event => show(0, event.target.checked)} /> {t('inbox.filter')}</label>
      {query.data && <Button variant="outline" disabled={read.isPending || !query.data.unreadCount}
        onClick={() => read.mutate(null)}>{t('inbox.readAll', { count: query.data.unreadCount })}</Button>}
    </div>
    {query.isPending && <p role="status">{t('inbox.loading')}</p>}
    {query.error && <RequestError error={query.error} retry={() => void query.refetch()} />}
    {read.error && <RequestError error={read.error} retry={() => read.mutate(read.variables)} />}
    {query.data?.items.length === 0 && <p role="status">{t('inbox.empty')}</p>}
    {query.data?.items.map(item => <article className="space-y-2 rounded-xl border border-border bg-surface p-4 wrap-anywhere" key={item.id}>
      <h2 className="font-semibold">{item.title}</h2>
      <time className="text-sm text-muted" dateTime={item.publishedAt}>{new Date(item.publishedAt).toLocaleString(i18n.language)}</time>
      <p className="whitespace-pre-wrap">{item.body}</p>
      {(!item.read || destination(item)) && <Button variant={item.read ? 'outline' : 'default'}
        disabled={read.isPending} onClick={() => read.mutate(item)}>
        {t(destination(item) ? item.read ? 'inbox.open' : 'inbox.readOpen' : 'inbox.read')}
      </Button>}
    </article>)}
    <div className="flex gap-2">
      {page > 0 && <Button variant="outline" onClick={() => show(page - 1)}>{t('inbox.previous')}</Button>}
      {query.data?.hasMore && <Button variant="outline" onClick={() => show(page + 1)}>{t('inbox.next')}</Button>}
    </div>
  </section>;
}
