import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { AudioPlayer } from '@/media/audio';
import { Recorder } from '@/media/recorder';
import { Button } from '@/components/ui/button';
import type { LessonActivity, LessonDetail } from '../types';
import { cancelShadowing, constraintsPath, pollShadowing, submitPath, submitShadowing, type ShadowingConstraints, type ShadowingView } from '../shadowing-api';

const terminal = new Set(['SUCCEEDED', 'FAILED', 'CANCELLED']);

function validActivity(data: LessonActivity, lesson: LessonDetail, activityId: string) {
  return data.lessonId === lesson.id && data.revision === lesson.revision && data.activity.id === activityId &&
    data.activity.enabled && data.activity.activityType === 'SHADOWING';
}

export function Shadowing({ lesson, activityId }: { lesson: LessonDetail; activityId: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const [index, setIndex] = useState(0);
  const [file, setFile] = useState<File | null>(null);
  const [attempt, setAttempt] = useState<ShadowingView>();
  const [failure, setFailure] = useState<unknown>();
  const activity = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'shadowing', lesson.id, lesson.revision, activityId],
    gcTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const data = await api.request<LessonActivity>(`/api/v1/lessons/${lesson.id}/activities/${activityId}`, { signal });
      if (!validActivity(data, lesson, activityId)) throw new HttpError(409, 'STALE_REVISION');
      return data;
    },
  });
  const sentence = activity.data?.sentences[index];
  const constraints = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'shadowing-constraints', lesson.id, activityId, sentence?.id, lesson.revision],
    enabled: Boolean(sentence),
    gcTime: 0,
    queryFn: ({ signal }) => api.request<ShadowingConstraints>(constraintsPath(lesson.id, activityId, sentence!.id, lesson.revision), { signal }),
  });
  useEffect(() => {
    if (!attempt?.attemptId || terminal.has(attempt.status)) return;
    let active = true;
    const timer = window.setInterval(() => {
      void pollShadowing(api, attempt.attemptId)
        .then(next => { if (active) setAttempt(next); })
        .catch(error => { if (active) setFailure(error); });
    }, 1000);
    return () => { active = false; window.clearInterval(timer); };
  }, [api, attempt?.attemptId, attempt?.status]);

  if (activity.error || constraints.error || failure) {
    const error = activity.error || constraints.error || failure;
    return <RequestError error={error} retry={() => { setFailure(undefined); void (activity.error ? activity.refetch() : constraints.refetch()); }} />;
  }
  if (!activity.data || !sentence) return <p role="status">{t('lessonDetail.loading')}</p>;
  const currentSentence = sentence;
  const done = attempt?.status === 'SUCCEEDED';
  const failed = attempt?.status === 'FAILED' || attempt?.status === 'CANCELLED';

  async function submit() {
    if (!file || !constraints.data || constraints.data.quotaAllowed === false || attempt) return;
    setFailure(undefined);
    try {
      const accepted = await submitShadowing(api, submitPath(lesson.id, activityId, currentSentence.id, lesson.revision), file, crypto.randomUUID());
      setAttempt({ ...accepted, status: 'QUEUED' });
      await client.invalidateQueries({ queryKey: ['learner', me.id, 'lessons'] });
    } catch (error) { if (!api.signal.aborted) setFailure(error); }
  }

  async function cancel() {
    if (!attempt || terminal.has(attempt.status)) return;
    try { await cancelShadowing(api, attempt.attemptId); setAttempt(current => current && { ...current, status: 'CANCELLED' }); }
    catch (error) { if (!api.signal.aborted) setFailure(error); }
  }

  function move(next: number) {
    if (next < 0 || next >= activity.data!.sentences.length || (!terminal.has(attempt?.status ?? '') && attempt)) return;
    setIndex(next); setFile(null); setAttempt(undefined); setFailure(undefined);
  }

  return <div className="min-w-0 space-y-5 wrap-anywhere">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="eyebrow">{t('shadowing.title')}</p><h1>{lesson.title}</h1></div>
      <Link className="font-semibold text-primary underline" to={`/lessons/${lesson.id}?activityId=${activityId}`}>{t('studio.back')}</Link>
    </header>
    <p role="status">{t('shadowing.progress', { current: index + 1, total: activity.data.sentences.length })}</p>
    <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
      <AudioPlayer source={{ path: `/api/v1/lessons/${lesson.id}/audio` }} sourceStartMs={currentSentence.audioStartMs ?? 0} sourceEndMs={currentSentence.audioEndMs ?? undefined} />
      <p className="text-lg" lang="en">{currentSentence.text}</p>
      {constraints.data && <p className="text-sm text-muted">{constraints.data.quotaAllowed === false ? String(constraints.data.lockReason ?? '') : t('shadowing.recordingLimit', { seconds: constraints.data.maxDurationSeconds })}</p>}
      {!done && !failed && <Recorder maxSeconds={constraints.data?.maxDurationSeconds ?? 30} maxBytes={constraints.data?.maxUploadBytes ?? 5_000_000} onRecorded={setFile} />}
      <div className="flex flex-wrap gap-2">
        {!done && !failed && <Button disabled={!file || !constraints.data || constraints.data.quotaAllowed === false || Boolean(attempt)} onClick={() => void submit()}>{t('shadowing.submit')}</Button>}
        {attempt && !terminal.has(attempt.status) && <Button variant="outline" onClick={() => void cancel()}>{t('shadowing.cancel')}</Button>}
        {done && <p role="status" className="font-semibold text-success">{t('shadowing.score', { score: attempt?.overallScore ?? 0 })}</p>}
        {attempt && !done && <p role="status">{t('shadowing.status', { status: attempt.status })}</p>}
      </div>
      {done && attempt?.words && <ul aria-label={t('shadowing.wordScores')} className="divide-y divide-border rounded-lg border border-border">{attempt.words.map((word, item) => <li key={`${word.surface}-${item}`} className="flex justify-between gap-3 p-2"><span>{word.surface}{word.ipa && <span className="text-muted"> · {word.ipa}</span>}</span><strong>{word.score}/100</strong></li>)}</ul>}
    </section>
    <nav className="flex justify-between gap-2" aria-label={t('shadowing.navigation')}>
      <Button variant="outline" disabled={!index || Boolean(attempt && !terminal.has(attempt.status))} onClick={() => move(index - 1)}>{t('shadowing.previous')}</Button>
      <Button variant="outline" disabled={index >= activity.data.sentences.length - 1 || Boolean(attempt && !terminal.has(attempt.status))} onClick={() => move(index + 1)}>{t('shadowing.next')}</Button>
    </nav>
  </div>;
}

export { Shadowing as Component };
