import { OpenSessions, Resume } from '@/assessment/session';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';
import { listTopics, startSession } from './grammar-api';


export function Component() {
  const { api } = useLearner();
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const resumeId = params.get('session');
  const [mode, setMode] = useState<'STUDY' | 'PRACTICE'>('STUDY');
  const [limit, setLimit] = useState(10);
  const topics = useQuery({ enabled: !resumeId, queryKey: ['grammar', 'topics'], queryFn: ({ signal }) => listTopics(api, signal) });
  const navigate = useNavigate();
  const start = useMutation({
    mutationFn: (id: string) => startSession(api, id, mode, limit),
    onSuccess: value => void navigate('/grammar?session=' + encodeURIComponent(value.id)),
  });
  if (resumeId) return <Resume domain="grammar" key={resumeId} id={resumeId} />;
  if (topics.isPending) return <main className="p-6" role="status">{t('grammar.loading')}</main>;
  if (topics.error) return <RequestError error={topics.error} retry={() => void topics.refetch()} />;
  return <main className="mx-auto max-w-4xl space-y-6 p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h1>{t('grammar.title')}</h1><Link className="underline" to="/">{t('vocabularyStudy.back')}</Link></div><OpenSessions domain="grammar" />{start.error && <RequestError error={start.error} />}<div className="flex flex-wrap gap-3"><label>{t('grammar.mode')}<select className="ml-2 min-h-11 rounded-xl border bg-surface px-3" value={mode} onChange={event => setMode(event.target.value as typeof mode)}><option value="STUDY">{t('grammar.study')}</option><option value="PRACTICE">{t('grammar.practice')}</option></select></label><label>{t('grammar.count')}<select className="ml-2 min-h-11 rounded-xl border bg-surface px-3" value={limit} onChange={event => setLimit(Number(event.target.value))}><option value="5">5</option><option value="10">10</option><option value="20">20</option></select></label></div><div className="grid gap-3 md:grid-cols-2">{topics.data?.items.map(topic => <article key={topic.id} className="rounded-xl border border-border bg-surface p-5"><h2>{topic.titleEn || topic.title}</h2><p className="text-muted">{topic.questionCount} {t('grammar.questions')}</p><Button className="mt-4" disabled={topic.locked || start.isPending || topic.questionCount === 0} onClick={() => start.mutate(topic.id)}>{topic.locked ? t('grammar.locked') : t('grammar.start')}</Button></article>)}</div></main>;
}
