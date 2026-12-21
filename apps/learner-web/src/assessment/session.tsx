import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { HttpError, type Page } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { checkQuestion, getSession, saveAnswers, submitSession } from '@/grammar/grammar-api';
import type { AssessmentSessionView as View } from '@/grammar/types';
import { NoteLink } from '@/notebook/source';

type Domain = View['domain'];
type Summary = Pick<View, 'id' | 'mode' | 'createdAt' | 'title'>;

export function OpenSessions({ domain }: { domain: Domain }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const [page, show] = useState(0);
  const sessions = useQuery({
    queryKey: ['learner', me.id, domain, 'open', page], gcTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => api.request<Page<Summary>>('/api/v1/assessment-sessions?domain=' + domain + '&status=OPEN&page=' + page, { signal }),
  });
  if (sessions.error) return <RequestError error={sessions.error} retry={() => void sessions.refetch()} />;
  if (!page && !sessions.data?.items.length) return null;
  return <section className="space-y-2">
    <h2>{t('resume.open')}</h2>
    {sessions.data?.items.map(item => <Link key={item.id} className="block min-h-11 underline" to={'/' + domain + '?session=' + item.id}>
      {item.title} · {item.mode} · {new Date(item.createdAt).toLocaleString()}
    </Link>)}
    {page > 0 && <Button onClick={() => show(page - 1)}>{t('resume.previous')}</Button>}
    {sessions.data?.hasMore && <Button onClick={() => show(page + 1)}>{t('resume.next')}</Button>}
  </section>;
}

export function Resume({ domain, id }: { domain: Domain; id: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const [generation, reload] = useState(0);
  const query = useQuery({
    queryKey: ['learner', me.id, 'assessment', domain, id, generation],
    gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false,
    queryFn: async ({ signal }) => {
      let serverTime = NaN;
      const started = performance.now();
      const session = await getSession(api, id, signal, date => { serverTime = Date.parse(date ?? ''); });
      return { session, serverTime, started };
    },
  });
  if (query.error) return <RequestError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending) return <p role="status">{t('resume.loading')}</p>;
  const { session, serverTime, started } = query.data;
  if (session.domain !== domain || session.id !== id) return <p role="alert">{t('resume.invalid')}</p>;
  return <Editor key={me.id + ':' + generation} initial={session} serverTime={serverTime} started={started}
    reload={() => reload(generation + 1)} />;
}

export function deadline(view: View) {
  const expiry = Date.parse(view.expiresAt);
  if (view.mode !== 'FULL_TEST') return expiry;
  const listening = view.listeningDurationSeconds;
  const reading = view.readingDurationSeconds;
  if (!listening || !reading || listening <= 0 || reading <= 0) return NaN;
  return Math.min(expiry, Date.parse(view.createdAt) + (listening + reading) * 1000);
}

type Action = { type: 'check'; id: string } | { type: 'save' | 'submit' };

function Editor({ initial, serverTime, started, reload }: {
  initial: View; serverTime: number; started: number; reload: () => void;
}) {
  const { api } = useLearner();
  const { t } = useTranslation();
  const [session, update] = useState(initial);
  const [answers, choose] = useState(initial.answers);
  const [savedAt, acknowledge] = useState<Date>();
  const timed = session.mode === 'FULL_TEST';
  const study = session.mode === 'STUDY';
  const open = session.status === 'OPEN';
  const [now, tick] = useState(() => performance.now());
  useEffect(() => {
    if (!open) return;
    const timer = setInterval(() => tick(performance.now()), timed ? 500 : 10000);
    return () => clearInterval(timer);
  }, [open, timed]);
  // Anchor to Core's HTTP Date and the request start. A device clock change cannot extend the test.
  const remaining = deadline(session) - (serverTime + now - started);
  const unknown = timed && !Number.isFinite(remaining);
  const expired = remaining <= 0;
  const draftExpired = serverTime + now - started >= Date.parse(session.expiresAt);
  const autoSubmitted = useRef(false);
  const editable = open && !unknown && !expired;
  const dirty = Object.keys(answers).some(id => answers[id] !== session.answers[id]);
  const { mutate, isPending, error } = useMutation({
    retry: false,
    mutationFn: async (action: Action): Promise<View> => {
      if (action.type === 'check') {
        const { feedback, revision } = await checkQuestion(api, session.id, action.id, session.revision, answers[action.id]);
        return { ...session, revision, answers: { ...session.answers, [action.id]: answers[action.id] },
          checkedFeedback: [...(session.checkedFeedback ?? []), feedback] };
      }
      const send = action.type === 'submit' ? submitSession : saveAnswers;
      return send(api, session.id, session.revision, answers);
    },
    onSuccess: (value, action) => {
      update(value);
      if (action.type !== 'check') choose(value.answers);
      acknowledge(new Date());
    },
  });
  useEffect(() => {
    if (!open || !timed || !expired || draftExpired || isPending || error || autoSubmitted.current) return;
    autoSubmitted.current = true;
    mutate({ type: 'submit' });
  }, [open, timed, expired, draftExpired, isPending, error, mutate]);
  const conflict = error instanceof HttpError && [409, 410].includes(error.status);
  useEffect(() => {
    if (study || !editable || !dirty || isPending || error) return;
    const timer = setTimeout(() => mutate({ type: 'save' }), 800);
    return () => clearTimeout(timer);
  }, [study, editable, dirty, isPending, error, answers, mutate]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const locked = !editable || isPending || conflict;
  const feedback = new Map((session.result?.questions ?? session.checkedFeedback ?? []).map(item => [item.id, item]));
  const seconds = Math.max(0, Math.ceil(remaining / 1000));
  const url = '/' + session.domain + '?session=' + session.id;
  return <main className="mx-auto max-w-3xl space-y-5 p-6">
    <header className="space-y-2">
      <h1>{session.domain === 'grammar' ? t('grammar.session') : t('toeic.session')}</h1>
      <p>{session.title} · {session.mode} · <span>{session.status}</span></p>
      <Link className="underline" to={url}>{t('resume.link')}</Link>
      {timed && open && !unknown && <p role="timer">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>}
      {open && (unknown || expired) && <p role="alert">{unknown ? t('resume.clock') : t('resume.timeUp')}</p>}
      {open && <p role="status">{isPending ? t('resume.pending') : dirty ? (study ? t('resume.studyDraft') : t('resume.dirty')) :
        savedAt ? t('resume.saved', { time: savedAt.toLocaleTimeString() }) : t('resume.loaded', { revision: session.revision })}</p>}
      {conflict ? <p role="alert">{t('resume.conflict')}</p> : error && <RequestError error={error} />}
      {open && <Button variant="outline" disabled={isPending} onClick={() => {
        if (!dirty || window.confirm(t('resume.discard'))) reload();
      }}>{t('resume.reload')}</Button>}
      {session.result && <p>{t('toeic.accuracy')} {session.result.accuracyPercent}%</p>}
      {session.domain === 'toeic' && session.status === 'SUBMITTED' &&
        <Link className="underline" to={'/toeic?review=' + session.id}>{t('toeic.history')}</Link>}
    </header>
    {!session.questions.length && <p>{t('grammar.empty')}</p>}
    {session.questions.map(question => {
      const checked = feedback.get(question.id);
      return <article id={'q' + question.number} key={question.id} className="rounded-xl border border-border bg-surface p-5">
        {session.domain === 'grammar' && <NoteLink source={url + '#q' + question.number} />}
        <p className="font-semibold">{question.number}. {question.text}</p>
        <div className="my-4 grid gap-2">{question.options.map(option => <Button key={option.key}
          disabled={locked || (study && !!session.answers[question.id])}
          aria-pressed={answers[question.id] === option.key}
          variant={answers[question.id] === option.key ? 'secondary' : 'outline'}
          onClick={() => {
            if (timed && deadline(session) <= serverTime + performance.now() - started) return;
            choose({ ...answers, [question.id]: option.key });
          }}>{option.key}. {option.text}</Button>)}</div>
        {study && open && answers[question.id] && !checked && <Button disabled={locked}
          onClick={() => mutate({ type: 'check', id: question.id })}>{t('grammar.check')}</Button>}
        {checked && <p role="status" className={checked.correct ? 'text-success' : 'text-danger'}>
          {checked.correct ? t('grammar.correct') : t('grammar.incorrect')} {checked.explanationVi}
        </p>}
      </article>;
    })}
    {open && <div className="flex flex-wrap gap-3">
      {!study && <Button variant="outline" disabled={locked || !dirty} onClick={() => mutate({ type: 'save' })}>{t('grammar.save')}</Button>}
      <Button disabled={isPending || conflict || unknown || draftExpired || (!expired && !Object.keys(answers).length)}
        onClick={() => mutate({ type: 'submit' })}>{session.domain === 'grammar' ? t('grammar.submit') : t('toeic.submit')}</Button>
    </div>}
  </main>;
}
