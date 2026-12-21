import { NoteLink } from '@/notebook/source';
import { OpenSessions, Resume } from '@/assessment/session';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';
import { getToeicSession, listToeic, listToeicHistory, startToeic } from './toeic-api';
import type { AssessmentSessionView } from '@/grammar/types';
export function Component() {
  const { api, me } = useLearner(); const { t } = useTranslation(); const location = useLocation(); const [params] = useSearchParams(); const reviewId = params.get('review'); const resumeId = params.get('session'); const [mode, setMode] = useState<'DRILL' | 'STUDY' | 'FULL_TEST'>('DRILL');
  const showHistory = location.pathname.endsWith('/history') || params.get('history') === '1';
  const catalog = useQuery({ enabled: !resumeId && !reviewId && !showHistory, queryKey: ['toeic', 'catalog'], queryFn: ({ signal }) => listToeic(api, signal) });
  const history = useQuery({ queryKey: ['learner', me.id, 'toeic', 'history'], gcTime: 0, enabled: showHistory && !reviewId && !resumeId, queryFn: ({ signal }) => listToeicHistory(api, signal) });
  const review = useQuery({ queryKey: ['learner', me.id, 'toeic', 'review', reviewId], gcTime: 0, enabled: Boolean(reviewId && !resumeId), queryFn: ({ signal }) => getToeicSession(api, reviewId!, signal) });
  const navigate = useNavigate();
  const start = useMutation({
    mutationFn: (id: string) => startToeic(api, id, mode),
    onSuccess: value => void navigate('/toeic?session=' + encodeURIComponent(value.id)),
  });
  if (resumeId) return <Resume domain="toeic" key={resumeId} id={resumeId} />;
  if (reviewId) {
    if (review.isPending) return <main className="p-6" role="status">{t('toeic.loading')}</main>;
    if (review.error) return <RequestError error={review.error} retry={() => void review.refetch()} />;
    const reviewed = review.data as (AssessmentSessionView & { result: { accuracyPercent?: number; totalScaledScore?: number | null; questions?: Array<{ number: number; correct: boolean; explanationVi: string | null }> } | null }) | undefined;
    if (reviewed?.domain !== 'toeic' || reviewed.status !== 'SUBMITTED') return <p role="alert">{t('resume.invalid')}</p>;
    return <main className="mx-auto max-w-4xl space-y-5 p-6"><Link className="underline" to="/toeic/history">{t('toeic.history')}</Link><h1>{reviewed?.title}</h1><p>{t('toeic.accuracy')}: {reviewed?.result?.accuracyPercent ?? '—'}% · {t('toeic.score')}: {reviewed?.result?.totalScaledScore ?? '—'}</p>{reviewed?.result?.questions && <div className="grid gap-3">{reviewed.result.questions.map(question => <article id={"q"+question.number} key={question.number} className="rounded-xl border border-border p-4"><NoteLink source={"/toeic?review="+reviewed.id+"#q"+question.number} /><strong>{question.number}</strong> <span className={question.correct ? 'text-success' : 'text-danger'}>{question.correct ? t('toeic.correct') : t('toeic.incorrect')}</span><p>{question.explanationVi ?? ''}</p></article>)}</div>}</main>;
  }

  if (location.pathname.endsWith('/history') || params.get('history') === '1') { if (history.isPending) return <main className="p-6" role="status">{t('toeic.loading')}</main>; if (history.error) return <RequestError error={history.error} retry={() => void history.refetch()} />; return <main className="mx-auto max-w-4xl space-y-5 p-6"><Link className="underline" to="/toeic">{t('vocabularyStudy.back')}</Link><h1>{t('toeic.history')}</h1>{history.data?.items.length ? <div className="grid gap-3">{history.data.items.map(item => <Link key={item.id} to={`/toeic?review=${item.id}`} className="rounded-xl border border-border bg-surface p-4"><h2>{item.title}</h2><p>{item.mode} · {item.result?.accuracyPercent ?? '—'}% · {item.result?.totalScaledScore ?? '—'}</p></Link>)}</div> : <p role="status">{t('toeic.noHistory')}</p>}</main>; }
  if (catalog.isPending) return <main className="p-6" role="status">{t('toeic.loading')}</main>;
  if (catalog.error) return <RequestError error={catalog.error} retry={() => void catalog.refetch()} />;
  return <main className="mx-auto max-w-5xl space-y-6 p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1>{t('toeic.title')}</h1><div className="flex flex-wrap gap-3"><Link className="underline" to="/toeic/history">{t('toeic.history')}</Link><Link className="underline" to="/">{t('vocabularyStudy.back')}</Link></div></div><OpenSessions domain="toeic" />{start.error && <RequestError error={start.error} />}<label>{t('toeic.mode')}<select className="ml-2 min-h-11 rounded-xl border bg-surface px-3" value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="DRILL">{t('toeic.drill')}</option><option value="STUDY">{t('toeic.study')}</option><option value="FULL_TEST">{t('toeic.fullTest')}</option></select></label><div className="grid gap-3 md:grid-cols-2">{catalog.data?.items.map(item => <article key={item.id} className="rounded-xl border border-border bg-surface p-5"><h2>{item.title}</h2><p className="text-muted">{item.year ?? ''} · {item.questionCount} {t('toeic.questions')}</p><Button className="mt-4" disabled={item.locked || start.isPending} onClick={() => start.mutate(item.id)}>{item.locked ? t('toeic.locked') : t('toeic.start')}</Button></article>)}</div></main>;
}
