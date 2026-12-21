import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { AudioPlayer } from '@/media/audio';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { LessonActivity, LessonDetail, LessonSentence } from '../types';

type ProgressResult = {
  matched: boolean;
  revealed?: boolean;
  serverScore?: number;
  firstWrongWordIndex?: number | null;
  nextHintWord?: string | null;
  expectedText?: string | null;
  translation?: string | null;
  sentence?: LessonSentence | null;
  activityCompleted?: boolean;
  completedItems?: number;
  totalItems?: number;
};

function validActivity(data: LessonActivity, lesson: LessonDetail, activityId: string) {
  return data.lessonId === lesson.id && data.revision === lesson.revision && data.activity.id === activityId &&
    data.activity.enabled && data.activity.activityType === 'DICTATION';
}

/** Toggle one occurrence of a word-pool item in the learner's answer. */
export function toggleWordPoolWord(answer: string, word: string) {
  const words = answer.trim() ? answer.trim().split(/\s+/) : [];
  const existing = words.findIndex(item => item === word);
  if (existing >= 0) words.splice(existing, 1);
  else words.push(word);
  return words.join(' ');
}

export function Dictation({ lesson, activityId }: { lesson: LessonDetail; activityId: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'dictation', lesson.id, lesson.revision, activityId],
    gcTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const data = await api.request<LessonActivity>(
        `/api/v1/lessons/${lesson.id}/activities/${activityId}?hintLevel=NONE&wordPool=true`,
        { signal },
      );
      if (!validActivity(data, lesson, activityId)) throw new HttpError(409, 'STALE_REVISION');
      return data;
    },
  });
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<ProgressResult | null>(null);
  const [reveal, setReveal] = useState(false);
  const [pool, setPool] = useState(true);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  const [focus, setFocus] = useState(false);
  const keyRef = useRef<string | undefined>(undefined);
  const inputRef = useRef<HTMLInputElement>(null);
  const data = query.data;
  const sentence = data?.sentences[index];

  useEffect(() => {
    inputRef.current?.focus();
  }, [index]);

  if (query.error || failure) {
    const error = query.error || failure;
    return <RequestError error={error} retry={() => {
      setFailure(undefined);
      if (error instanceof HttpError && error.status === 409) window.location.reload();
      else void query.refetch();
    }} />;
  }
  if (!data || !sentence) return <p role="status">{t(data ? 'dictation.empty' : 'lessonDetail.loading')}</p>;
  const activityData = data;
  const currentSentence = sentence;

  const expected = result?.expectedText || (currentSentence.attempted ? currentSentence.expectedText : null);
  const shownAnswer = expected && (reveal || currentSentence.attempted) ? expected : answer;
  const activityDone = activityData.activity.status === 'COMPLETED' || result?.activityCompleted === true;

  async function check(revealFull = false) {
    if (!answer.trim() && !revealFull) return;
    if (!keyRef.current) keyRef.current = crypto.randomUUID();
    setPending(true);
    setFailure(undefined);
    try {
      const next = await api.request<ProgressResult>(
        `/api/v1/lessons/${lesson.id}/activities/${activityId}/dictation/check-progress`,
        {
          method: 'POST',
          idempotencyKey: keyRef.current,
          body: JSON.stringify({ sentenceId: currentSentence.id, answer: answer.slice(0, 1000), revealFull }),
        },
      );
      if (api.signal.aborted) return;
      setResult(next);
      if (revealFull || next.expectedText) setReveal(true);
      if (next.matched) {
        keyRef.current = undefined;
        await client.invalidateQueries({ queryKey: ['learner', me.id, 'lessons'] });
      }
      setFocus(true);
    } catch (error) {
      if (!api.signal.aborted) {
        setPending(false);
        setFailure(error);
      }
      return;
    }
    if (!api.signal.aborted) setPending(false);
  }

  function move(nextIndex: number) {
    if (nextIndex < 0 || nextIndex >= activityData.sentences.length || pending) return;
    setIndex(nextIndex);
    setAnswer('');
    setResult(null);
    setReveal(false);
    setFailure(undefined);
    setFocus(false);
    keyRef.current = undefined;
  }

  return <div className="min-w-0 space-y-5 wrap-anywhere">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><p className="eyebrow">{t('dictation.title')}</p><h1>{lesson.title}</h1></div>
      <Link className="font-semibold text-primary underline" to={`/lessons/${lesson.id}?activityId=${activityId}`}>{t('studio.back')}</Link>
    </header>
    <p role="status">{t('dictation.progress', { completed: result?.completedItems ?? activityData.activity.completedItems, total: result?.totalItems ?? activityData.activity.totalItems })}</p>
    <section className="rounded-2xl border border-border bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <AudioPlayer source={{ path: `/api/v1/lessons/${lesson.id}/audio` }} sourceStartMs={currentSentence.audioStartMs ?? 0} sourceEndMs={currentSentence.audioEndMs ?? undefined} />
      </div>
      {activityData.properNounHints && currentSentence.properNounHints.length > 0 && <p className="rounded-lg bg-muted-surface p-3 text-sm"><strong>{t('dictation.properNouns')}</strong> {currentSentence.properNounHints.map(hint => hint.surfaceText).join(' · ')}</p>}
      <div className="flex items-center justify-between gap-3"><label htmlFor="dictation-answer" className="font-semibold">{t('dictation.answer')}</label><span className="text-sm text-muted">{shownAnswer.trim() ? shownAnswer.trim().split(/\s+/).length : 0}</span></div>
      <Input ref={inputRef} id="dictation-answer" value={shownAnswer} readOnly={reveal && Boolean(expected)} maxLength={1000} autoComplete="off" spellCheck={false} placeholder={t('dictation.placeholder')} onChange={event => { setAnswer(event.target.value); setResult(null); setReveal(false); keyRef.current = undefined; }} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void check(); } }} />
      {pool && currentSentence.wordPool.length > 0 && <div className="flex flex-wrap gap-2" aria-label={t('dictation.wordPool')}>{currentSentence.wordPool.map((word, item) => <button type="button" className="rounded-full border border-border px-3 py-1.5 text-sm" key={`${word}-${item}`} aria-pressed={answer.trim().split(/\s+/).includes(word)} onClick={() => { setAnswer(value => toggleWordPoolWord(value, word)); setReveal(false); inputRef.current?.focus(); }}>{word}</button>)}</div>}
      {result?.nextHintWord && !result.matched && <p role="status" className="text-sm text-primary">{t('dictation.nextHint', { word: result.nextHintWord })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending || !answer.trim() || activityDone} onClick={() => void check()}>{t(pending ? 'dictation.sending' : 'dictation.check')}</Button>
        <Button variant="outline" disabled={pending} onClick={() => setPool(value => !value)}>{t(pool ? 'dictation.hidePool' : 'dictation.showPool')}</Button>
        <Button variant="outline" disabled={pending || Boolean(expected)} onClick={() => void check(true)}>{t('dictation.reveal')}</Button>
      </div>
      {result && <p role="status" className={result.matched ? 'text-success' : 'text-danger'}>{result.matched ? t('dictation.correct', { score: result.serverScore ?? 0 }) : t('dictation.incorrect')}</p>}
      {expected && <p className="rounded-lg bg-muted-surface p-3" data-testid="dictation-answer-reveal">{expected}{result?.translation && <><br /><span className="text-muted">{result.translation}</span></>}</p>}
      {failure !== undefined && <RequestError error={failure} retry={() => void check()} />}
      {focus && <span className="sr-only" aria-live="polite">{t('dictation.focusRestored')}</span>}
    </section>
    <nav className="flex flex-wrap justify-between gap-2" aria-label={t('dictation.navigation')}>
      <Button variant="outline" disabled={!index || pending} onClick={() => move(index - 1)}>{t('dictation.previous')}</Button>
      <span>{index + 1}/{activityData.sentences.length}</span>
      <Button disabled={index >= activityData.sentences.length - 1 || pending} onClick={() => move(index + 1)}>{t('dictation.next')}</Button>
    </nav>
  </div>;
}

export { Dictation as Component };
