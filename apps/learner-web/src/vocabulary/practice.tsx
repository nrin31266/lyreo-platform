import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLearner } from '@/auth/gate';
type Question = { id: string; prompt: string; mode: string };
type Session = { id: string; revision: number; questions: Question[]; status: string };
type Check = { correct: boolean; correctAnswer?: string | null };
export function Component() {
  const { api } = useLearner(); const { t } = useTranslation(); const [params] = useSearchParams(); const unitId = params.get('unit');
  const [session, setSession] = useState<Session>(); const [answer, setAnswer] = useState(''); const [feedback, setFeedback] = useState<Check>();
  const start = useQuery({ queryKey: ['vocabulary', 'practice', unitId], enabled: Boolean(unitId), queryFn: async () => { const value = await api.request<Session>(`/api/v1/vocabulary/units/${unitId}/sessions`, { method: 'POST', idempotencyKey: crypto.randomUUID(), body: JSON.stringify({ mode: 'GUESS_WORD', limit: 10, interactionVersion: 2 }) }); setSession(value); return value; } });
  const current = session?.questions[0] ?? start.data?.questions[0];
  const check = useMutation({ mutationFn: () => api.request<Check>(`/api/v1/vocabulary/sessions/${session?.id ?? start.data?.id}/questions/${current?.id}/check`, { method: 'POST', idempotencyKey: crypto.randomUUID(), body: JSON.stringify({ revision: session?.revision ?? start.data?.revision, answer, giveUp: false }) }), onSuccess: setFeedback });
  if (!unitId) return <p role="alert" className="p-6">{t('vocabularyStudy.unitRequired')}</p>;
  if (start.isPending && !current) return <p role="status" className="p-6">{t('vocabularyStudy.practiceLoading')}</p>;
  if (start.error) return <RequestError error={start.error} retry={() => void start.refetch()} />;
  if (!current) return <p role="status" className="p-6">{t('vocabularyStudy.practiceEmpty')}</p>;
  return <main className="mx-auto max-w-2xl space-y-5 p-6"><h1>{t('vocabularyStudy.practice')}</h1><p className="text-muted">{current.prompt}</p><Input aria-label={t('vocabularyStudy.answer')} value={answer} onChange={event => setAnswer(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && answer.trim()) void check.mutateAsync(); }} autoComplete="off" /><Button disabled={!answer.trim() || check.isPending} onClick={() => void check.mutateAsync()}>{t('vocabularyStudy.check')}</Button>{feedback && <p role="status" className={feedback.correct ? 'text-success' : 'text-danger'}>{feedback.correct ? t('vocabularyStudy.correct') : t('vocabularyStudy.tryAgain')}{feedback.correctAnswer && ` · ${feedback.correctAnswer}`}</p>}</main>;
}
