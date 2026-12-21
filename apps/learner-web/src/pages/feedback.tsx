import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';

const categories = ['BUG', 'SUGGESTION', 'RATING'] as const;
const flags = ['TEXT', 'TRANSLATION', 'TIMING', 'AUDIO', 'SCORE', 'OTHER'] as const;
const difficulties = ['EASY', 'RIGHT', 'HARD'] as const;
const path = '/api/v1/learner/feedback';
type Source = { sourceType: string; sourceId?: string; sourceRevision?: number };
type Ticket = Source & {
  id: string; category: typeof categories[number]; message: string; createdAt: string;
  flag?: typeof flags[number]; stars?: number; difficulty?: typeof difficulties[number];
  revision: number; reply?: string;
};
const field = 'mt-1 block min-h-11 w-full rounded-xl border border-border bg-surface p-3';

function sourceFrom(params: URLSearchParams): Source {
  const sourceType = params.get('type');
  const sourceId = params.get('id');
  const revision = params.get('revision');
  if ((sourceType === 'LESSON' || sourceType === 'SENTENCE') && sourceId &&
      /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(sourceId) && revision && /^\d{1,12}$/.test(revision)) {
    return { sourceType, sourceId, sourceRevision: Number(revision) };
  }
  return { sourceType: 'SYSTEM' };
}

function SourceLabel({ source }: { source: Source }) {
  const { t } = useTranslation();
  if (!source.sourceId) return null;
  const text = source.sourceType === 'LESSON' ? t('tickets.lesson') :
    source.sourceType === 'SENTENCE' ? t('tickets.sentence') : source.sourceType;
  return <p className="text-muted wrap-anywhere">
    {source.sourceType === 'LESSON' ? <Link className="underline" to={'/lessons/' + source.sourceId}>{text}</Link> : text}
    {' · '}{source.sourceId}{source.sourceRevision != null && ' · ' + t('tickets.revision', { revision: source.sourceRevision })}
  </p>;
}

function FeedbackForm({ source, current, finish }: { source: Source; current?: Ticket; finish?: () => void }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const [category, setCategory] = useState(current?.category ?? (source.sourceType === 'LESSON' ? 'RATING' : 'BUG'));
  const [message, setMessage] = useState(current?.message ?? '');
  const [image, setImage] = useState<File>();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error' | 'conflict'>('idle');
  const retry = useRef<{ body: string; key: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!message.trim() || status === 'sending') return;
    const data = new FormData(event.currentTarget);
    const rating = category === 'RATING' ? { stars: Number(data.get('stars')), difficulty: data.get('difficulty') } : {};
    const payload = {
      ...current ? { revision: current.revision } : { ...source, category, flag: data.get('flag') },
      ...rating, message: message.trim(),
    };
    const body = JSON.stringify(payload);
    if (retry.current?.body !== body) retry.current = { body, key: crypto.randomUUID() };
    setStatus('sending');
    try {
      const requestBody = !current && image ? (() => { const form = new FormData(); form.append('feedback', new Blob([body], { type: 'application/json' })); form.append('image', image); return form; })() : body;
      const ticket = await api.request<Ticket>(current ? path + '/' + current.id : path, {
        method: current ? 'PUT' : 'POST', idempotencyKey: current ? undefined : retry.current.key, body: requestBody,
      });
      retry.current = null;
      setMessage('');
      setStatus('sent');
      client.setQueryData(['learner', me.id, 'feedback', ticket.id], [ticket]);
      void client.invalidateQueries({ queryKey: ['learner', me.id, 'feedback'] });
      finish?.();
    } catch (error) {
      setStatus(error instanceof HttpError && error.status === 409 ? 'conflict' : 'error');
    }
  }

  return <form onSubmit={event => void submit(event)} onChange={() => setStatus('idle')}>
    <fieldset className="space-y-4 rounded-2xl border border-border bg-surface p-5" disabled={status === 'sending'}>
      {!current && <>
        <SourceLabel source={source} />
        <label className="block">{t('tickets.category')}
          <select className={field} value={category} onChange={event => setCategory(event.target.value as Ticket['category'])}>
            {categories.map(value => <option key={value} value={value}>{t(`tickets.${value}`)}</option>)}
          </select>
        </label>
        {category === 'BUG' && <label className="block">{t('tickets.flag')}
          <select name="flag" className={field} defaultValue="OTHER">
            {flags.map(value => <option key={value} value={value}>{t(`tickets.${value}`)}</option>)}
          </select>
        </label>}
      </>}
      {category === 'RATING' && <div className="grid grid-cols-2 gap-3">
        <label>{t('tickets.stars')}
          <select required name="stars" className={field} defaultValue={current?.stars ?? ''}>
            <option disabled value="">—</option>
            {[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} ★</option>)}
          </select>
        </label>
        <label>{t('tickets.difficulty')}
          <select required name="difficulty" className={field} defaultValue={current?.difficulty ?? ''}>
            <option disabled value="">—</option>
            {difficulties.map(value => <option key={value} value={value}>{t(`tickets.${value}`)}</option>)}
          </select>
        </label>
      </div>}
      {!current && <label className="block">{t('tickets.attachment' as never)}<input type="file" accept="image/png" className="mt-1 block" onChange={event => setImage(event.target.files?.[0])} /></label>}
      <label className="block">{t('helpHub.feedbackMessage')}
        <textarea required maxLength={2000} rows={5} className={field} value={message} onChange={event => setMessage(event.target.value)} />
      </label>
      <Button type="submit" disabled={!message.trim()}>{t(current ? 'tickets.update' : 'helpHub.feedbackSubmit')}</Button>
      {finish && <Button type="button" variant="ghost" onClick={finish}>{t('tickets.cancel')}</Button>}
      {status === 'sent' && <p role="status">{t('helpHub.feedbackSent')}</p>}
      {status === 'error' && <p role="alert">{t('helpHub.feedbackError')}</p>}
      {status === 'conflict' && <p role="alert">{t('tickets.conflict')}</p>}
    </fieldset>
  </form>;
}

function TicketCard({ ticket, detail }: { ticket: Ticket; detail: boolean }) {
  const { t, i18n } = useTranslation();
  const [editing, setEditing] = useState(false);
  return <article className="space-y-3 rounded-xl border border-border p-4 wrap-anywhere">
    <h3 className="font-semibold">{t(`tickets.${ticket.category}`)} · {t(ticket.reply ? 'tickets.closed' : 'tickets.open')}</h3>
    <time dateTime={ticket.createdAt}>{new Date(ticket.createdAt).toLocaleString(i18n.language)}</time>
    <SourceLabel source={ticket} />
    {ticket.flag && <p>{t(`tickets.${ticket.flag}`)}</p>}
    {ticket.difficulty && <p>{ticket.stars} ★ · {t(`tickets.${ticket.difficulty}`)}</p>}
    <p className="whitespace-pre-wrap">{ticket.message}</p>
    {ticket.reply && <blockquote className="whitespace-pre-wrap border-l-2 border-primary pl-3">
      <strong>{t('tickets.reply')}</strong><p>{ticket.reply}</p>
    </blockquote>}
    {!detail && <Button asChild variant="outline"><Link to={'/feedback/' + ticket.id}>{t('tickets.view')}</Link></Button>}
    {detail && !ticket.reply && (editing
      ? <FeedbackForm source={ticket} current={ticket} finish={() => setEditing(false)} />
      : <Button onClick={() => setEditing(true)}>{t('tickets.edit')}</Button>)}
  </article>;
}

export function Component() {
  const { t } = useTranslation();
  const { api, me } = useLearner();
  const { ticketId } = useParams();
  const [params] = useSearchParams();
  const query = useQuery({
    queryKey: ['learner', me.id, 'feedback', ticketId ?? 'history'],
    queryFn: async ({ signal }) => ticketId
      ? [await api.request<Ticket>(path + '/' + encodeURIComponent(ticketId), { signal })]
      : api.request<Ticket[]>(path, { signal }),
    gcTime: 0, refetchOnMount: 'always',
  });
  const heading = t(ticketId ? 'tickets.details' : 'helpHub.feedbackTitle');
  return <main className="mx-auto max-w-2xl space-y-6 p-6">
    <title>{heading}</title><h1>{heading}</h1>
    {ticketId ? <Link to="/feedback" className="underline">{t('tickets.back')}</Link> : <>
      <p className="text-muted">{t('helpHub.feedbackSubtitle')}</p>
      <FeedbackForm key={me.id + params.toString()} source={sourceFrom(params)} />
      <h2 className="text-lg font-semibold">{t('tickets.history')}</h2>
    </>}
    {query.isPending && <p role="status">{t('tickets.loading')}</p>}
    {query.error && <RequestError error={query.error} retry={() => void query.refetch()} />}
    {query.data?.length === 0 && <p>{t('tickets.empty')}</p>}
    {query.data?.map(ticket => <TicketCard key={ticket.id + ':' + ticket.revision} ticket={ticket} detail={!!ticketId} />)}
  </main>;
}
