import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { listCollections, type VocabularyCollection } from '@/vocabulary/collections-api';

type ContinueLearning = { hasNext: boolean; pathId?: string; pathName?: string; sectionTitle?: string; itemId?: string; contentType?: string; contentTitle?: string | null; completedRequiredItems?: number; totalRequiredItems?: number };
type Analytics = { hasHistory: boolean; today?: { studySeconds?: number }; week?: { studySeconds?: number; activeDays?: number; lessonCount?: number; vocabularyReviewCount?: number } };

function continuePath(type?: string) {
  switch (type) {
    case 'VOCABULARY_REVIEW': return '/vocabulary';
    case 'GRAMMAR_PRACTICE': return '/grammar';
    case 'TOEIC_DRILL': case 'TOEIC_TEST': return '/toeic';
    default: return '/lessons';
  }
}

export function Component() {
  const { api, profile, me } = useLearner();
  const { t, i18n } = useTranslation();
  const [minutes, setMinutes] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(`lyreo.home.duration:${me.id}`));
      return [5, 15, 30, 60].includes(saved) ? saved : 15;
    } catch { return 15; /* Device preference is optional. */ }
  });
  const saveMinutes = (value: number) => {
    setMinutes(value);
    try { localStorage.setItem(`lyreo.home.duration:${me.id}`, String(value)); } catch { /* Keep the session usable. */ }
  };
  const continuation = useQuery({ queryKey: ['curriculum', 'continue'], queryFn: ({ signal }) => api.request<ContinueLearning>('/api/v1/curriculum/continue', { signal }) });
  const analytics = useQuery({ queryKey: ['analytics', 'overview'], queryFn: ({ signal }) => api.request<Analytics>('/api/v1/analytics/overview', { signal }) });
  const collections = useQuery({ queryKey: ['vocabulary', 'collections'], queryFn: ({ signal }) => listCollections(api, signal) });
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const due = (collections.data ?? []).reduce((total: number, item: VocabularyCollection) => total + Math.max(0, item.dueCount), 0);
  const name = profile.displayName?.trim() || me.displayName?.trim();
  const next = continuation.data?.hasNext ? continuation.data : null;
  const queryError = analytics.error && !analytics.data ? analytics.error : continuation.error && !continuation.data ? continuation.error : null;
  if (queryError) return <RequestError error={queryError} retry={() => { void analytics.refetch(); void continuation.refetch(); void collections.refetch(); }} />;

  return <div className="mx-auto max-w-6xl space-y-8 p-6">
    <header className="page-heading">
      <p className="eyebrow">{t('homeDashboard.eyebrow', 'Today')}</p>
      <h1>{name ? t('homeDashboard.greeting', { name, defaultValue: `Welcome back, ${name}` }) : t('homeDashboard.title', 'Your study home')}</h1>
      <p>{t('homeDashboard.subtitle', 'Choose one focused action and keep your learning momentum.')}</p>
    </header>

    <section className="grid gap-4 lg:grid-cols-[1.4fr_1fr]" aria-label={t('homeDashboard.continueSection', 'Continue learning')}>
      <article className="rounded-2xl border border-border bg-surface p-6">
        <p className="text-sm font-semibold text-primary">{t('homeDashboard.continueEyebrow', 'Continue learning')}</p>
        {continuation.isPending ? <p className="mt-4" role="status">{t('homeDashboard.loading', 'Loading your plan…')}</p> : next ? <>
          <h2 className="mt-2 text-2xl font-semibold">{next.contentTitle || next.pathName || t('homeDashboard.nextActivity', 'Next activity')}</h2>
          <p className="mt-2 text-muted">{[next.pathName, next.sectionTitle].filter(Boolean).join(' · ')}</p>
          <p className="mt-3 text-sm text-muted">{t('homeDashboard.pathProgress', { completed: next.completedRequiredItems ?? 0, total: next.totalRequiredItems ?? 0, defaultValue: `${next.completedRequiredItems ?? 0}/${next.totalRequiredItems ?? 0} required steps` })}</p>
          <Link className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground" to={continuePath(next.contentType)}>{t('homeDashboard.continueAction', 'Continue')}</Link>
        </> : <>
          <h2 className="mt-2 text-2xl font-semibold">{t('homeDashboard.noNext', 'Choose your next learning path')}</h2>
          <p className="mt-2 text-muted">{t('homeDashboard.noNextHint', 'Browse the library when you are ready for a new path.')}</p>
          <Link className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground" to="/lessons">{t('homeDashboard.explore', 'Explore lessons')}</Link>
        </>}
      </article>
      <article className="rounded-2xl border border-border bg-surface p-6">
        <h2 className="text-lg font-semibold">{t('homeDashboard.today', 'Today')}</h2>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Metric label={t('homeDashboard.studyTime', 'Study time')} value={`${Math.round((analytics.data?.today?.studySeconds ?? 0) / 60)} min`} />
          <Metric label={t('homeDashboard.weekDays', 'Active days')} value={number.format(analytics.data?.week?.activeDays ?? 0)} />
          <Metric label={t('homeDashboard.weekLessons', 'Lessons')} value={number.format(analytics.data?.week?.lessonCount ?? 0)} />
          <Metric label={t('homeDashboard.dueWords', 'Words due')} value={number.format(due)} />
        </div>
        {!analytics.data?.hasHistory && <p className="mt-4 text-sm text-muted">{t('homeDashboard.noHistory', 'Your first completed activity will appear here.')}</p>}
        <Link className="mt-5 inline-flex min-h-11 items-center rounded-xl border px-4 font-semibold" to="/progress">{t('homeDashboard.viewProgress', 'View progress')}</Link>
      </article>
    </section>

    <section className="rounded-2xl border border-border bg-surface p-6" aria-labelledby="today-plan-heading">
      <div className="flex flex-wrap items-center justify-between gap-4"><div><h2 id="today-plan-heading" className="text-xl font-semibold">{t('homeDashboard.planTitle', 'Plan today')}</h2><p className="text-muted">{t('homeDashboard.planHint', 'Set a time box for this device. It does not change your account goal.')}</p></div><strong>{minutes} min</strong></div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[5, 15, 30, 60].map(value => <button key={value} type="button" aria-pressed={minutes === value} onClick={() => saveMinutes(value)} className={`min-h-11 rounded-xl border px-3 font-semibold ${minutes === value ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}>{value} min</button>)}</div>
    </section>

    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label={t('homeDashboard.quickActions', 'Quick actions')}>
      <QuickAction to="/vocabulary" title={t('homeActions.vocabulary')} detail={due ? t('homeDashboard.dueCount', { count: due, defaultValue: `${due} words due` }) : t('homeDashboard.noDue', 'No words due')} />
      <QuickAction to="/grammar" title={t('homeActions.grammar')} detail={t('homeDashboard.practiceAny', 'Practice a focused topic')} />
      <QuickAction to="/toeic" title={t('homeActions.toeic')} detail={t('homeDashboard.practiceAny', 'Practice a focused topic')} />
      <QuickAction to="/lessons/create" title={t('homeDashboard.personalLesson', 'Create a personal lesson')} detail={t('homeDashboard.youtubeHint', 'Use a permitted YouTube clip')} />
    </section>
  </div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-muted-surface p-3"><p className="text-sm text-muted">{label}</p><strong className="text-xl">{value}</strong></div>;
}
function QuickAction({ to, title, detail }: { to: string; title: string; detail: string }) {
  return <Link className="rounded-2xl border border-border bg-surface p-4 transition-colors hover:bg-muted-surface" to={to}><strong className="block">{title}</strong><span className="mt-1 block text-sm text-muted">{detail}</span></Link>;
}
