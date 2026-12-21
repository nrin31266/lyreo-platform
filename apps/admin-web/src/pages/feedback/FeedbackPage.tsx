import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const base = '/api/v1/admin/feedback';
const categories = ['BUG', 'SUGGESTION', 'RATING'] as const;
type Ticket = {
  id: string; category: typeof categories[number]; message: string; createdAt: string; revision: number;
  sourceType: string; sourceId?: string; sourceRevision?: number;
  flag?: 'TEXT' | 'TRANSLATION' | 'TIMING' | 'AUDIO' | 'SCORE' | 'OTHER';
  stars?: number; difficulty?: 'EASY' | 'RIGHT' | 'HARD';
};

function TicketRow({ ticket }: { ticket: Ticket }) {
  const { t, i18n } = useTranslation('admin');
  const client = useQueryClient();
  const [reply, setReply] = useState('');
  const close = useMutation({
    mutationFn: () => api(base + '/' + ticket.id + '/close', {
      method: 'POST', body: JSON.stringify({ revision: ticket.revision, reply: reply.trim() }),
    }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin-feedback'] }),
  });
  return <article className="space-y-3 rounded-xl border p-5 wrap-anywhere">
    <h2 className="font-semibold">{t(`tickets.${ticket.category}`)} · {new Date(ticket.createdAt).toLocaleString(i18n.language)}</h2>
    {ticket.sourceId && <p className="text-sm text-muted-foreground">{t('tickets.source')} · {ticket.sourceType} · {ticket.sourceId}
      {ticket.sourceRevision != null && ' · ' + t('tickets.revision', { revision: ticket.sourceRevision })}</p>}
    {ticket.flag && <p>{t(`tickets.${ticket.flag}`)}</p>}
    {ticket.difficulty && <p>{ticket.stars} ★ · {t(`tickets.${ticket.difficulty}`)}</p>}
    <p className="whitespace-pre-wrap">{ticket.message}</p>
    <label className="grid gap-2">{t('tickets.reply')}
      <Textarea rows={3} maxLength={2000} value={reply} disabled={close.isPending}
        onChange={event => setReply(event.target.value)} />
    </label>
    <Button disabled={!reply.trim() || close.isPending || close.isSuccess} onClick={() => close.mutate()}>
      {t('tickets.close')}
    </Button>
    {close.isError && <p role="alert">{t('tickets.failed')}</p>}
  </article>;
}

export function FeedbackPage() {
  const { t } = useTranslation('admin');
  const [category, setCategory] = useState('');
  const query = useQuery({
    queryKey: ['admin-feedback', category],
    queryFn: ({ signal }) => api<Ticket[]>(base + (category ? '?category=' + category : ''), { signal }),
    gcTime: 0,
  });
  const ratings = query.data?.flatMap(row => row.stars ? [row.stars] : []) ?? [];
  return <main className="max-w-3xl space-y-5">
    <h1 className="text-2xl font-semibold">{t('tickets.queue')}</h1>
    <div className="flex flex-wrap items-center gap-3">
      <select className="rounded-lg border bg-background p-2" aria-label={t('tickets.category')} value={category}
        onChange={event => setCategory(event.target.value)}>
        <option value="">{t('tickets.all')}</option>
        {categories.map(value => <option key={value} value={value}>{t(`tickets.${value}`)}</option>)}
      </select>
      <Button variant="outline" onClick={() => void query.refetch()}>{t('tickets.reload')}</Button>
    </div>
    {ratings.length > 0 && <p>{t('tickets.sample', { count: ratings.length })} · {(ratings.reduce((a,b) => a + b, 0) / ratings.length).toFixed(1)} ★</p>}
    {query.isPending && <p role="status">{t('tickets.loading')}</p>}
    {query.error && <p role="alert">{t('tickets.error')}</p>}
    {query.data?.length === 0 && <p role="status">{t('tickets.empty')}</p>}
    {query.data?.map(ticket => <TicketRow key={ticket.id + ':' + ticket.revision} ticket={ticket} />)}
  </main>;
}
