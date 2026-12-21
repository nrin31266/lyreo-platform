import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { HttpError, type ApiClient, type Page } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLearner } from '@/auth/gate';

type Summary = { id: string; unitTitle: string; mode: string; createdAt: string };
type Question = {
  id: string; prompt: string; mode: string; maskedTerm: string; hintsRemaining: number;
  checked: boolean; wrongAttemptCount?: number; latestAttemptId?: string | null;
};
type Feedback = { questionId: string; correct: boolean; gaveUp: boolean; correctAnswer: string; learnerAnswer: string | null };
type Session = Summary & {
  revision: number; interactionVersion: number; questions: Question[]; status: 'OPEN' | 'SUBMITTED' | 'EXPIRED';
  checkedFeedback: Feedback[]; answers: Record<string, string>;
  result: { correctCount: number; totalCount: number; accuracyPercent: number; questions: Feedback[] } | null;
};
type Command = { kind: 'check' | 'hint' | 'giveUp' | 'submit'; key: string };
const root = '/api/v1/vocabulary';
const sessions = root + '/sessions';
const practice = '/vocabulary/practice';
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

async function read(api: ApiClient, id: string, signal?: AbortSignal) {
  const session = await api.request<Session>(sessions + '/' + id, { signal });
  if (session.id !== id || session.mode !== 'GUESS_WORD' || session.questions.some(q =>
    q.mode !== 'GUESS_WORD' || 'correctAnswer' in q || 'baseTerm' in q || !uuid.test(q.id))) {
    throw new HttpError(400, 'INVALID_SESSION');
  }
  return session;
}

export function Component() {
  const { me } = useLearner();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const id = params.get('session');
  const unit = params.get('unit');
  if ((id !== null && !uuid.test(id)) || (unit !== null && !uuid.test(unit))) return <p role="alert">{t('resume.invalid')}</p>;
  return <main className="mx-auto max-w-2xl space-y-5 p-6">
    <Link className="underline" to={id ? practice : '/vocabulary'}>{t('vocabularyStudy.back')}</Link>
    <h1>{t('vocabularyStudy.practice')}</h1>
    {id ? <SessionLoader key={(me?.id ?? '') + id} id={id} /> : <Picker key={(me?.id ?? '') + unit} unit={unit} />}
  </main>;
}

function Picker({ unit }: { unit: string | null }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [page, show] = useState(0);
  const [key] = useState(() => crypto.randomUUID());
  const list = useQuery({
    queryKey: ['learner', me?.id ?? '', 'practice', 'open', unit, page], gcTime: 0,
    queryFn: ({ signal }) => api.request<Page<Summary>>(sessions + '?status=OPEN&page=' + page + (unit ? '&unitId=' + unit : ''), { signal }),
  });
  const start = useMutation({
    retry: false,
    mutationFn: () => api.request<Session>(root + '/units/' + unit + '/sessions', {
      method: 'POST', idempotencyKey: key,
      body: JSON.stringify({ mode: 'GUESS_WORD', limit: 10, interactionVersion: 2 }),
    }),
    onSuccess: session => void navigate(practice + '?session=' + session.id),
  });
  const open = list.data?.items.filter(item => item.mode === 'GUESS_WORD');
  return <>
    {unit ? <Button disabled={start.isPending} onClick={() => start.mutate()}>{t('vocabularyStudy.start')}</Button> :
      <Link className="underline" to="/vocabulary">{t('vocabularyStudy.unitRequired')}</Link>}
    {start.error && <RequestError error={start.error} />}
    <h2>{t('resume.open')}</h2>
    {list.isPending ? <p role="status">{t('resume.loading')}</p> :
      list.error ? <RequestError error={list.error} retry={() => void list.refetch()} /> :
        open?.length ? open.map(item => <Link className="block min-h-11 underline" key={item.id} to={practice + '?session=' + item.id}>
          {item.unitTitle} · {new Date(item.createdAt).toLocaleString()}
        </Link>) : <p>{t('guess.none')}</p>}
    {page > 0 && <Button onClick={() => show(page - 1)}>{t('resume.previous')}</Button>}
    {list.data?.hasMore && <Button onClick={() => show(page + 1)}>{t('resume.next')}</Button>}
  </>;
}

function SessionLoader({ id }: { id: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const [generation, load] = useState(0);
  const query = useQuery({
    queryKey: ['learner', me?.id ?? '', 'practice', id, generation],
    queryFn: ({ signal }) => read(api, id, signal),
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false,
  });
  if (query.error) return <RequestError error={query.error} retry={() => void query.refetch()} />;
  if (query.isPending) return <p role="status">{t('resume.loading')}</p>;
  if (!query.data.questions.length) return <p role="status">{t('vocabularyStudy.practiceEmpty')}</p>;
  return <Exercise key={generation} initial={query.data} reload={() => load(generation + 1)} />;
}

function Exercise({ initial, reload }: { initial: Session; reload: () => void }) {
  const { api } = useLearner();
  const { t } = useTranslation();
  const [session, update] = useState(initial);
  const [index, go] = useState(() => Math.max(0, initial.questions.findIndex(q => !q.checked)));
  const [draft, edit] = useState<string>();
  const question = session.questions[index];
  const feedback = (session.result?.questions ?? session.checkedFeedback).find(item => item.questionId === question.id);
  const answer = draft ?? session.answers[question.id] ?? '';
  const open = session.status === 'OPEN';
  const pending = session.questions.findIndex(q => !q.checked);
  const mutation = useMutation({
    retry: false,
    mutationFn: async ({ kind, key }: Command) => {
      const path = sessions + '/' + session.id;
      const options = { method: 'POST', idempotencyKey: key };
      if (kind === 'submit') {
        return api.request<Session>(path + '/submit', { ...options, body: JSON.stringify({ revision: session.revision }) });
      }
      const target = path + '/questions/' + question.id;
      if (kind === 'hint') {
        await api.request(target + '/hint', options);
      } else {
        await api.request(target + '/check', { ...options, body: JSON.stringify({
          revision: session.revision, giveUp: kind === 'giveUp', answer: kind === 'giveUp' ? undefined : answer,
        }) });
      }
      // A hint has no revision. Read the authoritative mask, attempts and permitted feedback together.
      return read(api, session.id);
    },
    onSuccess: (next, command) => {
      update(next);
      if (command.kind !== 'hint' || next.questions[index]?.id !== question.id || next.questions[index]?.checked) edit(undefined);
      if (next.questions[index]?.id !== question.id) go(Math.max(0, next.questions.findIndex(q => !q.checked)));
    },
  });
  const problem = mutation.error;
  const stale = problem instanceof HttpError && [409, 410].includes(problem.status);
  const uncertain = problem instanceof HttpError && [0, 408, 429, 500, 502, 503, 504].includes(problem.status);
  const disabled = mutation.isPending || stale || uncertain;
  const act = (kind: Command['kind']) => {
    if (disabled || !open) return;
    mutation.mutate({ kind, key: crypto.randomUUID() });
  };
  function move(to: number) {
    if (draft !== undefined && !window.confirm(t('resume.discard'))) return;
    edit(undefined);
    go(to);
  }
  return <>
    <header className="space-y-1">
      <h2>{session.unitTitle}</h2>
      <p>{index + 1}/{session.questions.length} · {session.status}</p>
      <Link className="underline" to={practice + '?session=' + session.id}>{t('resume.link')}</Link>
    </header>
    {session.result && <p>{session.result.correctCount}/{session.result.totalCount} · {session.result.accuracyPercent}%</p>}
    <p className="text-lg">{question.prompt}</p>
    <p className="font-mono text-xl tracking-widest">{question.maskedTerm}</p>
    {open && !question.checked && <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      if (answer.trim()) act('check');
    }}>
      <Input aria-label={t('vocabularyStudy.answer')} maxLength={500} disabled={disabled} autoComplete="off"
        value={answer} onChange={event => edit(event.target.value)} />
      {draft !== undefined && <p className="text-sm text-muted">{t('guess.local')}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={disabled || !answer.trim()}>{t('vocabularyStudy.check')}</Button>
        <Button type="button" variant="outline" disabled={disabled || !question.hintsRemaining} onClick={() => act('hint')}>
          {t('guess.hint')} ({question.hintsRemaining})
        </Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={() => act('giveUp')}>{t('guess.giveUp')}</Button>
      </div>
    </form>}
    {feedback && (!open || question.checked) ? <p role="status">
      {feedback.correct ? t('vocabularyStudy.correct') : t('guess.solution')} · {feedback.correctAnswer}
    </p> : open && !!question.wrongAttemptCount && <p role="status">{t('vocabularyStudy.tryAgain')}</p>}
    {stale ? <p role="alert">{t('resume.conflict')}</p> :
      problem && <RequestError error={problem} retry={uncertain ? () => mutation.mutate(mutation.variables!) : undefined} />}
    <div className="flex flex-wrap gap-2">
      {index > 0 && <Button variant="outline" disabled={disabled} onClick={() => move(index - 1)}>{t('guess.previous')}</Button>}
      {index + 1 < session.questions.length && <Button disabled={disabled} onClick={() => move(index + 1)}>{t('guess.next')}</Button>}
      {open && index + 1 === session.questions.length && pending >= 0 && pending !== index &&
        <Button disabled={disabled} onClick={() => move(pending)}>{t('guess.unfinished')}</Button>}
      {open && pending === -1 && <Button disabled={disabled} onClick={() => act('submit')}>{t('guess.submit')}</Button>}
      {open && <Button variant="outline" disabled={mutation.isPending} onClick={() => {
        if (draft === undefined || window.confirm(t('resume.discard'))) reload();
      }}>{t('resume.reload')}</Button>}
    </div>
  </>;
}
