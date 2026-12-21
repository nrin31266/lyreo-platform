import { RiArrowLeftLine, RiFlagLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { timestamp } from '@/media/controls';
import { categoryName } from '../catalog';
import { SaveLesson } from '../shelf';
import type { LessonActivityType, LessonDetail } from '../types';

type Attempt = {
  attemptId: string;
  sentenceId: string | null;
  activityType: LessonActivityType;
  serverScore: number;
  answerText: string | null;
  expectedText: string | null;
  createdAt: string;
};
type Props = { lessonId: string; preview?: boolean; autoWatch?: boolean; activityId?: string };
const withdrawn = (error: unknown) => error instanceof HttpError && [403, 404].includes(error.status);

function Back() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const { t } = useTranslation();
  const text = <><RiArrowLeftLine aria-hidden />{t('lessonDetail.back')}</>;
  return state?.fromCatalog ? <Button variant="ghost" onClick={() => void navigate(-1)}>{text}</Button>
    : <Button variant="ghost" asChild><Link to="/lessons">{text}</Link></Button>;
}

export function LessonOverview({ lessonId, preview, activityId, autoWatch }: Props) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'detail', lessonId],
    queryFn: ({ signal }) => api.request<LessonDetail>('/api/v1/lessons/' + lessonId, { signal }),
    gcTime: 0, refetchOnMount: 'always',
  });
  const [failure, deny] = useState<unknown>();
  const error = query.error || failure;
  if (error) return <div className="space-y-4">
    {!preview && <Back />}
    <RequestError error={error} retry={() => {
      void query.refetch().then(result => { if (result.isSuccess) deny(undefined); });
    }} />
    {error instanceof HttpError && error.status === 403 &&
      <Button asChild variant="outline"><Link to="/account/entitlements">{t('lessonDetail.plan')}</Link></Button>}
  </div>;
  if (!query.data) return <p role="status">{t('lessonDetail.loading')}</p>;
  const watch = autoWatch && query.data.activities.find(a => a.enabled && a.activityType === 'WATCH');
  if (watch && !query.data.locked) return <Navigate replace to={'/lessons/' + lessonId + '/activities/' + watch.id} />;
  return <Summary key={lessonId + (activityId ?? '')} detail={query.data} preview={preview} requested={activityId} deny={deny} />;
}

function Summary({ detail, requested, preview, deny }: {
  detail: LessonDetail; requested?: string; preview?: boolean; deny: (reason: unknown) => void;
}) {
  const { t, i18n } = useTranslation();
  const { api } = useLearner();
  const [activity, select] = useState(detail.activities.find(a => a.enabled && a.id === requested)?.id ?? '');
  const [reported, mark] = useState<string[]>([]);
  const [sending, pending] = useState('');
  const [failure, fail] = useState<{ id: string; reason: unknown }>();
  const Heading = preview ? 'h2' : 'h1';
  const progress = detail.progress;
  const full = '/lessons/' + detail.id + (activity ? '?activityId=' + activity : '');
  async function report(id: string) {
    if (sending || reported.includes(id)) return;
    pending(id);
    fail(undefined);
    try {
      const response = await api.request<{ id: string }>('/api/v1/lessons/' + detail.id + '/sentences/' + id + '/report', { method: 'POST' });
      if (response.id !== id) throw new HttpError(502);
      if (!api.signal.aborted) mark(previous => [...previous, id]);
    } catch (error) {
      if (!api.signal.aborted) {
        if (withdrawn(error)) deny(error);
        else fail({ id, reason: error });
      }
    } finally { if (!api.signal.aborted) pending(''); }
  }
  return <div className="min-w-0 space-y-6 wrap-anywhere">
    {!preview && <><title>{detail.title + ' · Lyreo'}</title><Back /></>}
    <header className="space-y-3">
      <p className="text-sm font-semibold text-primary">{[t(`lessonDetail.${detail.sourceType}`),
        detail.channelTitle, detail.cefr !== 'UNKNOWN' && detail.cefr, detail.accent,
        ...detail.categories.map(c => categoryName(c, i18n.language))].filter(Boolean).join(' · ')}</p>
      <Heading className={preview ? 'text-2xl font-bold' : ''}>{detail.title}</Heading>
      <p className="text-muted">{detail.description}</p>
      <div className="flex flex-wrap items-center gap-3">
        {preview && <Button asChild><Link to={full} state={{ fromCatalog: true }}>{t('lessonDetail.open')}</Link></Button>}
        {detail.activities.filter(a => a.enabled).map(item => <Button key={item.id} asChild variant={item.activityType === 'WATCH' ? 'default' : 'outline'}>
          <Link to={'/lessons/' + detail.id + '/activities/' + item.id}>{t(item.activityType === 'WATCH' ? 'lessonDetail.WATCH' : item.activityType === 'DICTATION' ? 'lessonDetail.DICTATION' : 'lessonDetail.SHADOWING')}</Link>
        </Button>)}
        <SaveLesson lessonId={detail.id} />
        <Button variant="outline" asChild>
          <Link to={`/feedback?type=LESSON&id=${detail.id}&revision=${detail.revision}`}>{t('tickets.link')}</Link>
        </Button>
      </div>
    </header>
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{t('lessonDetail.progress')}</h2>
      <p>{t(`lessonDetail.${progress.status}`)} {progress.totalPracticeActivities > 0 &&
        <span>· {progress.completedActivities}/{progress.totalPracticeActivities}</span>}</p>
      <div role="group" aria-label={t('lessonDetail.activity')} className="flex flex-wrap items-stretch gap-2">
        <Button variant={activity ? 'outline' : 'default'} aria-pressed={!activity} onClick={() => select('')}>{t('lessonDetail.all')}</Button>
        {detail.activities.map(a => <Button key={a.id} aria-label={t(`lessonDetail.${a.activityType}`)}
          aria-pressed={activity === a.id} disabled={!a.enabled} variant={activity === a.id ? 'default' : 'outline'}
          className="max-w-full flex-col gap-1 py-3" onClick={() => select(a.id)}>
          <strong>{t(`lessonDetail.${a.activityType}`)}</strong>
          <span>{a.enabled ? t(`lessonDetail.${a.status}`) : t('lessonDetail.disabled')} · {a.completedItems}/{a.totalItems}</span>
          {a.bestScore != null && <span>{t('lessonDetail.best', { score: a.bestScore })}</span>}
          {a.lastPracticedAt && <span>{t('lessonDetail.last', { date: new Date(a.lastPracticedAt).toLocaleDateString(i18n.language) })}</span>}
        </Button>)}
      </div>
      {requested && !activity && !detail.activities.some(a => a.id === requested && a.enabled) &&
        <p role="status">{t('lessonDetail.unavailableActivity')}</p>}
    </section>
    <History key={activity} activity={activity} lesson={detail} deny={deny} />
    <section>
      <h2 className="text-lg font-bold">{t('lessonDetail.sentences', { total: detail.sentences.length })}</h2>
      <ol className="divide-y divide-border">
        {detail.sentences.map((s, i) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span>{t('lessonDetail.sentence', { number: i + 1 })} · {t('lessonDetail.words', { count: s.wordCount })}
            {s.audioStartMs != null && ' · ' + timestamp(s.audioStartMs)}</span>
          {detail.sourceType === 'YOUTUBE' && <Button variant="ghost" className="max-w-full"
            disabled={!!sending || reported.includes(s.id)} onClick={() => void report(s.id)}>
            <RiFlagLine aria-hidden />{t(reported.includes(s.id) ? 'lessonDetail.reported' :
              sending === s.id ? 'lessonDetail.sending' : 'lessonDetail.report', { number: i + 1 })}
          </Button>}
          <Link className="underline" to={`/feedback?type=SENTENCE&id=${s.id}&revision=${detail.revision}`}>
            {t('tickets.report', { number: i + 1 })}
          </Link>
          {failure?.id === s.id && <RequestError error={failure.reason} retry={() => void report(s.id)} />}
        </li>)}
      </ol>
    </section>
  </div>;
}

function History({ lesson, activity, deny }: {
  lesson: LessonDetail; activity: string; deny: (error: unknown) => void;
}) {
  const { t, i18n } = useTranslation();
  const { api, me } = useLearner();
  const [page, go] = useState(0);
  const [sentence, filter] = useState('');
  const history = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'history', lesson.id, activity, sentence, page],
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      if (activity) params.set('activityId', activity);
      if (sentence) params.set('sentenceId', sentence);
      try {
        return await api.page<Attempt>('/api/v1/lessons/' + lesson.id + '/attempts?' + params, page, 5, signal);
      } catch (error) {
        if (!signal.aborted && withdrawn(error)) deny(error);
        throw error;
      }
    },
  });
  const data = history.data;
  return <section className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-bold">{t('lessonDetail.history')}</h2>
      <select aria-label={t('lessonDetail.filter')} value={sentence} className="min-h-11 max-w-full rounded-lg border border-input bg-surface px-2"
        onChange={event => { go(0); filter(event.target.value); }}>
        <option value="">{t('lessonDetail.allSentences')}</option>
        {lesson.sentences.map((s, i) => <option key={s.id} value={s.id}>{t('lessonDetail.sentence', { number: i + 1 })}</option>)}
      </select>
    </div>
    {history.isError ? <RequestError error={history.error} retry={() => void history.refetch()} />
      : !data ? <p role="status">{t('lessonDetail.historyLoading')}</p>
      : !data.items.length ? <p role="status" className="text-muted">{t('lessonDetail.empty')}</p>
      : <ol className="divide-y divide-border rounded-xl bg-muted-surface px-4">
        {data.items.map(item => <li key={item.attemptId} className="space-y-1 py-3">
          <div className="flex flex-wrap justify-between gap-2 text-sm">
            <span>{t(`lessonDetail.${item.activityType}`)} · {new Date(item.createdAt).toLocaleString(i18n.language)}</span>
            <strong>{t('lessonDetail.score', { score: item.serverScore })}</strong>
          </div>
          {item.answerText && <p><span className="text-sm text-muted">{t('lessonDetail.answer')} </span><span lang="en">{item.answerText}</span></p>}
          {item.expectedText && <p><span className="text-sm text-muted">{t('lessonDetail.expected')} </span>
            <span lang="en" data-lookup="sentence" tabIndex={-1}>{item.expectedText}</span></p>}
        </li>)}
      </ol>}
    {!!data && (page > 0 || data.hasMore) && <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={!page} onClick={() => go(page - 1)}>{t('lessonDetail.prev')}</Button>
      <p role="status">{t('lessonDetail.page', { page: page + 1, total: Math.ceil(data.total / data.size) })}</p>
      <Button variant="outline" disabled={!data.hasMore} onClick={() => go(page + 1)}>{t('lessonDetail.next')}</Button>
    </div>}
  </section>;
}
