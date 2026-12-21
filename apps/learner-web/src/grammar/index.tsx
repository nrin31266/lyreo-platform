import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';
import { checkQuestion, listTopics, saveAnswers, startSession, submitSession } from './grammar-api';
import type { AssessmentSessionView } from './types';

export function Component() {
  const { api } = useLearner();
  const { t } = useTranslation();
  const [session, setSession] = useState<AssessmentSessionView>();
  const [mode, setMode] = useState<'STUDY' | 'PRACTICE'>('STUDY');
  const [limit, setLimit] = useState(10);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<Record<string, { correct: boolean; explanationVi: string | null }>>({});
  const topics = useQuery({ queryKey: ['grammar', 'topics'], queryFn: ({ signal }) => listTopics(api, signal) });
  const start = useMutation({ mutationFn: (id: string) => startSession(api, id, mode, limit), onSuccess: value => { setSession(value); setAnswers(value.answers ?? {}); setFeedback({}); } });
  const check = useMutation({ mutationFn: ({ questionId, answer }: { questionId: string; answer: string }) => checkQuestion(api, session!.id, questionId, session!.revision, answer), onSuccess: (value, input) => { setFeedback(current => ({ ...current, [input.questionId]: value.feedback })); setSession(current => current && ({ ...current, revision: value.revision })); } });
  const save = useMutation({ mutationFn: () => saveAnswers(api, session!.id, session!.revision, answers), onSuccess: value => setSession(value) });
  const submit = useMutation({ mutationFn: () => submitSession(api, session!.id, session!.revision, answers), onSuccess: value => setSession(value) });
  if (topics.isPending) return <main className="p-6" role="status">{t('grammar.loading')}</main>;
  if (topics.error) return <RequestError error={topics.error} retry={() => void topics.refetch()} />;
  if (!session) return <main className="mx-auto max-w-4xl space-y-6 p-6"><div className="flex items-center justify-between"><h1>{t('grammar.title')}</h1><Link className="underline" to="/">{t('vocabularyStudy.back')}</Link></div><div className="flex flex-wrap gap-3"><label>{t('grammar.mode')}<select className="ml-2 min-h-11 rounded-xl border bg-surface px-3" value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="STUDY">{t('grammar.study')}</option><option value="PRACTICE">{t('grammar.practice')}</option></select></label><label>{t('grammar.count')}<select className="ml-2 min-h-11 rounded-xl border bg-surface px-3" value={limit} onChange={event => setLimit(Number(event.target.value))}><option value="5">5</option><option value="10">10</option><option value="20">20</option></select></label></div><div className="grid gap-3 md:grid-cols-2">{topics.data?.items.map(topic => <article key={topic.id} className="rounded-xl border border-border bg-surface p-5"><h2>{topic.titleEn || topic.title}</h2><p className="text-muted">{topic.questionCount} {t('grammar.questions')}</p><Button className="mt-4" disabled={topic.locked || start.isPending || topic.questionCount === 0} onClick={() => start.mutate(topic.id)}>{topic.locked ? t('grammar.locked') : t('grammar.start')}</Button></article>)}</div></main>;
  if (!session.questions.length) return <main className="p-6" role="status">{t('grammar.empty')}</main>;
  return <main className="mx-auto max-w-3xl space-y-5 p-6"><div className="flex items-center justify-between"><div><p className="text-sm text-muted">{session.title}</p><h1>{t('grammar.session')}</h1></div><span role="status">{session.status}</span></div>{session.questions.map(question => <article key={question.id} className="rounded-xl border border-border bg-surface p-5"><p className="font-semibold">{question.number}. {question.text}</p><div className="mt-4 grid gap-2">{question.options.map(option => <Button key={option.key} variant={answers[question.id] === option.key ? 'secondary' : 'outline'} onClick={() => setAnswers(current => ({ ...current, [question.id]: option.key }))}>{option.key}. {option.text}</Button>)}</div>{answers[question.id] && session.mode === 'STUDY' && <Button className="mt-4" onClick={() => check.mutate({ questionId: question.id, answer: answers[question.id] })}>{t('grammar.check')}</Button>}{feedback[question.id] && <p className={feedback[question.id].correct ? 'mt-3 text-success' : 'mt-3 text-danger'} role="status">{feedback[question.id].correct ? t('grammar.correct') : t('grammar.incorrect')}{feedback[question.id].explanationVi && ` · ${feedback[question.id].explanationVi}`}</p>}</article>)}<div className="flex flex-wrap gap-3"><Button variant="outline" disabled={save.isPending} onClick={() => save.mutate()}>{t('grammar.save')}</Button><Button disabled={submit.isPending || Object.keys(answers).length === 0} onClick={() => submit.mutate()}>{t('grammar.submit')}</Button></div></main>;
}
