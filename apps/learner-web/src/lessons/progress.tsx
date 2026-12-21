import { RiArrowLeftLine, RiCheckLine, RiCloseLine } from '@remixicon/react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { HttpError } from '@/api/errors';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { uuid } from './catalog';
import {
  cancelPersonalLesson, formatClockMs, getPersonalStatus, isPersonalPending, removePersonalLesson,
  type PersonalLessonEntry,
} from './personal-api';
import './progress.css';

const shelf = '/lessons?tab=mine';
const stages = ['audio', 'transcript', 'timing', 'content', 'finish'] as const;

function activeStage({ operation, step }: PersonalLessonEntry) {
  if (step === 'GENERATING_IPA' || (operation === 'CONTENT' && step === 'CHECKPOINT_SAVED')) return 4;
  if (operation === 'CONTENT' || step === 'GENERATING_CONTENT') return 3;
  if (operation === 'ALIGN' || step === 'ALIGNING' || step === 'CHECKPOINT_SAVED') return 2;
  if (step === 'FETCHING_CAPTIONS' || step === 'TRANSCRIBING') return 1;
  return 0;
}

function denied(error: unknown) {
  return error instanceof HttpError && [401, 403, 404, 410].includes(error.status);
}

function useProgress(id: string, invalidate: () => void) {
  const { api } = useLearner();
  const [entry, setEntry] = useState<PersonalLessonEntry>();
  const [error, setError] = useState<unknown>();
  const [reconnecting, setReconnecting] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, api.signal]);
    let timer: number | undefined;
    function apply(next: PersonalLessonEntry) {
      signal.throwIfAborted();
      if (next?.id !== id || typeof next.title !== 'string' ||
          !(isPersonalPending(next) || next.state === 'READY' || next.state === 'FAILED')) {
        throw new HttpError(200, 'INVALID_RESPONSE');
      }
      setEntry(next);
      if (isPersonalPending(next)) return true;
      setReconnecting(false);
      invalidate();
      return false;
    }

    async function subscribe() {
      try {
        for await (const event of api.events('/api/v1/lessons/mine/' + id + '/stream', { signal, timeoutMs: 30_000 })) {
          if (event.event !== 'lesson-progress') continue;
          if (!apply(JSON.parse(event.data))) return;
          setReconnecting(false);
        }
      } catch (cause) {
        if (signal.aborted) return;
        if (denied(cause)) {
          setError(cause);
          return;
        }
      }
      if (signal.aborted) return;
      // A normal EOF can also miss the transition to a successor job.
      setReconnecting(true);
      await refresh(true);
    }

    async function refresh(reconnect: boolean) {
      if (signal.aborted) return;
      try {
        if (!apply(await getPersonalStatus(api, id, signal))) return;
        if (reconnect) timer = window.setTimeout(() => { if (!signal.aborted) void subscribe(); }, 2000);
        else void subscribe();
      } catch (cause) {
        if (!signal.aborted) setError(cause);
      }
    }

    void refresh(false);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [api, id, invalidate, attempt]);

  function retry() {
    setEntry(undefined);
    setError(undefined);
    setReconnecting(false);
    setAttempt(value => value + 1);
  }
  return { entry, error, reconnecting, retry };
}

export function Component() {
  const { lessonId } = useParams();
  const { me } = useLearner();
  const { t } = useTranslation();
  return <div className="build-progress">
    <title>{t('progress.title') + ' · Lyreo'}</title>
    <Link className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" to={shelf}>
      <RiArrowLeftLine aria-hidden />{t('progress.back')}
    </Link>
    <h1 className="text-2xl font-bold">{t('progress.title')}</h1>
    {lessonId && uuid.test(lessonId)
      ? <Status key={me.id + lessonId} id={lessonId.toLowerCase()} />
      : <p role="alert">{t('lessons.missing')}</p>}
  </div>;
}

function Status({ id }: { id: string }) {
  const { t } = useTranslation();
  const { me, api } = useLearner();
  const client = useQueryClient();
  const invalidate = useCallback(() => {
    void client.invalidateQueries({ queryKey: ['learner', me.id, 'lessons'] });
    void client.invalidateQueries({ queryKey: ['learner', me.id, 'entitlements'] });
  }, [client, me.id]);
  const { entry, error, reconnecting, retry } = useProgress(id, invalidate);
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState<'cancel' | 'remove'>();
  const write = useMutation({
    mutationFn: async (action: 'cancel' | 'remove') => {
      if (action === 'cancel') await cancelPersonalLesson(api, id);
      else await removePersonalLesson(api, id);
    },
    onSuccess: invalidate,
  });
  if (write.isError && denied(write.error)) return <RequestError error={write.error} />;
  if (error && !write.isPending) return <RequestError error={error} retry={denied(error) ? undefined : retry} />;
  if (!entry) return <p role="status">{t('progress.loading')}</p>;

  const { state, videoId, startMs, endMs, progress } = entry;
  const pending = isPersonalPending(entry);
  const action = pending ? 'cancel' : 'remove';
  const current = state === 'READY' ? stages.length : activeStage(entry);
  return <section className="build-card">
    <header>
      <h2 className="text-xl font-semibold">{entry.title}</h2>
      <p className="text-sm text-muted tabular-nums">{formatClockMs(startMs)} – {formatClockMs(endMs)}</p>
    </header>
    <div role="status">
      <strong className={state === 'FAILED' ? 'text-danger' : 'text-primary'}>{t(`progress.${state}`)}</strong>
      {pending && typeof progress === 'number' && progress >= 0 && progress <= 100 &&
        <p className="text-sm tabular-nums">{t('progress.percent', { percent: progress })}</p>}
      {reconnecting && <p>{t('progress.reconnect')}</p>}
    </div>
    <ol>
      {stages.map((name, i) => <li key={name} aria-current={i === current ? 'step' : undefined}
        data-state={i < current ? 'done' : i > current ? 'waiting' : state}>
        <span aria-hidden>{i < current ? <RiCheckLine /> : i === current && state === 'FAILED' ? <RiCloseLine /> : i + 1}</span>
        {t(`progress.${name}`)}
      </li>)}
    </ol>
    {pending && <p className="text-sm text-muted">{t('progress.leave')}</p>}
    {state === 'FAILED' && <p role="alert">{t(entry.error === 'NOT_ENGLISH' ? 'progress.english' : 'progress.failed')}</p>}
    <div className="flex flex-wrap items-center gap-3">
      {state === 'READY' && <Button asChild><Link to={'/lessons/' + id}>{t('progress.choose')}</Link></Button>}
      {state === 'FAILED' && videoId && <Button asChild>
        <Link to="/lessons/create" state={{ retry: { videoId, startMs, endMs } }}>{t('progress.retry')}</Link>
      </Button>}
      {entry.origin === 'CREATED' && (confirm === action ? <>
        <p className="w-full">{t(pending ? 'progress.cancelQuestion' : 'progress.removeQuestion')}</p>
        <Button variant="destructive" disabled={write.isPending} onClick={() => write.mutate(action, {
          onSuccess: () => void navigate(shelf, { replace: true }),
        })}>{t('progress.confirm')}</Button>
        <Button variant="outline" disabled={write.isPending} onClick={() => setConfirm(undefined)}>{t('progress.dismiss')}</Button>
      </> : <Button variant="destructive" disabled={write.isPending} onClick={() => setConfirm(action)}>{t(`progress.${action}`)}</Button>)}
    </div>
    {write.isError && <RequestError error={write.error} />}
  </section>;
}
