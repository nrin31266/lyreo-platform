import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';

type ActivityWindow = {
  fromDate?: string;
  toDate?: string;
  activeDays: number;
  studySeconds: number;
  lessonCount: number;
  vocabularyReviewCount: number;
  grammarAnswerCount: number;
  toeicQuestionCount: number;
};

type Skill = { skillCode: string; score: number | null; sampleCount: number };
type DailyActivity = { date: string; studySeconds: number; lessonCount: number; vocabularyReviewCount: number; grammarAnswerCount: number; toeicQuestionCount: number };
type Weakness = {
  weaknessType: string;
  weaknessKey: string;
  severity: number;
  sampleCount: number;
  label?: string;
  labelEn?: string;
};
type Overview = {
  hasHistory: boolean;
  today?: ActivityWindow;
  week?: ActivityWindow;
  daily?: DailyActivity[];
  skills?: Skill[];
  weaknesses?: Weakness[];
};

const emptyWindow: ActivityWindow = {
  activeDays: 0,
  studySeconds: 0,
  lessonCount: 0,
  vocabularyReviewCount: 0,
  grammarAnswerCount: 0,
  toeicQuestionCount: 0,
};

const skillKeys: Record<string, string> = {
  GENERAL: 'general',
  LISTENING: 'listening',
  SPEAKING: 'speaking',
  VOCABULARY: 'vocabulary',
  GRAMMAR: 'grammar',
  TOEIC_LISTENING: 'toeicListening',
  TOEIC_READING: 'toeicReading',
};

const minutes = (seconds: number) => `${Math.round(Math.max(0, seconds) / 60)} min`;

function weaknessPath(type: string, key: string) {
  if (type.startsWith('GRAMMAR')) return '/grammar';
  if (type.startsWith('TOEIC')) return '/toeic';
  if (type === 'LESSON_ACTIVITY') return `/lessons?activity=${encodeURIComponent(key)}`;
  return '/vocabulary';
}

export function Component() {
  const { api } = useLearner();
  const { t, i18n } = useTranslation();
  const label = (key: string, fallback: string) => t(key, { defaultValue: fallback });
  const query = useQuery({
    queryKey: ['analytics', 'overview'],
    queryFn: ({ signal }) => api.request<Overview>('/api/v1/analytics/overview', { signal }),
  });

  if (query.isPending) {
    const loading = label('progress.loading', 'Loading progress…');
    return <section role="status" aria-label={loading}>{loading}</section>;
  }
  if (query.error) return <RequestError error={query.error} retry={() => void query.refetch()} />;

  const data = query.data ?? { hasHistory: false };
  const today = data.today ?? emptyWindow;
  const week = data.week ?? today;
  const skills = data.skills ?? [];
  const weaknesses = data.weaknesses ?? [];
  const daily = data.daily ?? [];
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const maxDailySeconds = Math.max(1, ...daily.map(item => item.studySeconds));

  return <div className="space-y-8">
    <header className="page-heading">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="eyebrow">{label('progress.pageTitle', 'Progress')}</p>
          <h1>{label('progress.overview', 'Your learning overview')}</h1>
          <p>{data.hasHistory
            ? label('progress.overviewHint', 'A clear view of your recent practice and the next areas to improve.')
            : label('progress.noActivity', 'Complete a lesson to start building your progress history.')}</p>
        </div>
        <Link className="underline" to="/">{label('vocabularyStudy.back', 'Back')}</Link>
      </div>
    </header>

    <section aria-labelledby="activity-heading">
      <h2 id="activity-heading" className="mb-3 text-xl font-semibold">{label('progress.activity', 'Activity')}</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [label('progress.today', 'Today'), minutes(today.studySeconds)],
          [label('progress.week', 'Last 7 days'), minutes(week.studySeconds)],
          [label('progress.activeDays', 'Active days'), number.format(week.activeDays)],
          [label('progress.completed', 'Lessons completed'), number.format(week.lessonCount)],
        ].map(([key, value]) => <article key={key} className="rounded-xl border border-border bg-surface p-5">
          <p className="text-sm text-muted">{key}</p><strong className="text-2xl">{value}</strong>
        </article>)}
      </div>
    </section>

    {daily.length > 0 && <section aria-labelledby="heatmap-heading">
      <h2 id="heatmap-heading" className="mb-3 text-xl font-semibold">{label('progress.heatmap', 'Study days')}</h2>
      <div className="grid grid-cols-7 gap-2" role="list" aria-label={label('progress.heatmap', 'Study days')}>
        {daily.map(item => {
          const intensity = item.studySeconds / maxDailySeconds;
          const date = new Date(`${item.date}T00:00:00Z`);
          const title = `${date.toLocaleDateString(i18n.resolvedLanguage, { weekday: 'short', month: 'short', day: 'numeric' })}: ${minutes(item.studySeconds)}`;
          return <div key={item.date} role="listitem" title={title} aria-label={title}
            className="min-h-11 rounded-lg border border-border p-2 text-center text-xs"
            style={{ backgroundColor: `color-mix(in srgb, var(--primary) ${Math.max(8, Math.round(intensity * 100))}%, var(--surface))` }}>
            <span className="block text-muted">{date.toLocaleDateString(i18n.resolvedLanguage, { weekday: 'short' })}</span>
            <strong>{Math.round(item.studySeconds / 60)}</strong>
          </div>;
        })}
      </div>
    </section>}

    <section aria-labelledby="skills-heading">
      <h2 id="skills-heading" className="mb-3 text-xl font-semibold">{label('progress.skills', 'Skills')}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(skillKeys).map(([code, key]) => {
          const skill = skills.find(item => item.skillCode === code);
          const sampleCount = skill?.sampleCount ?? 0;
          const score = sampleCount > 0 && skill?.score != null
            ? Math.max(0, Math.min(100, skill.score)) : null;
          return <article key={code} className="rounded-xl border border-border bg-surface p-4">
            <div className="flex justify-between gap-3">
              <span>{label(`progress.skill.${key}`, key.replace(/([A-Z])/g, ' $1'))}</span>
              <span className="text-sm text-muted">{sampleCount > 0
                ? `${number.format(sampleCount)} ${label('progress.samples', 'samples')}`
                : label('progress.noData', 'No data')}</span>
            </div>
            {score != null && <div className="mt-3 flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted-surface" role="progressbar"
                aria-label={label(`progress.skill.${key}`, key)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(score)}>
                <div className="h-full rounded-full bg-primary" style={{ width: `${score}%` }} />
              </div>
              <strong>{Math.round(score)}%</strong>
            </div>}
          </article>;
        })}
      </div>
    </section>

    <section aria-labelledby="weakness-heading" className="rounded-xl border border-border bg-surface p-5">
      <h2 id="weakness-heading" className="text-xl font-semibold">{label('progress.weakAreas', 'Practice areas')}</h2>
      {weaknesses.length ? <ul className="mt-4 grid gap-3">
        {weaknesses.slice(0, 8).map(area => <li key={`${area.weaknessType}:${area.weaknessKey}`} className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span>{i18n.language.startsWith('vi') ? area.label ?? area.weaknessKey : area.labelEn ?? area.label ?? area.weaknessKey}</span>
            <strong>{Math.round(Math.max(0, Math.min(100, area.severity)))}%</strong>
          </div>
          <p className="mt-1 text-sm text-muted">{number.format(area.sampleCount)} {label('progress.samples', 'samples')}</p>
          <Link className="mt-3 inline-flex min-h-11 items-center rounded-lg border px-3 font-semibold text-primary hover:bg-muted-surface"
            to={weaknessPath(area.weaknessType, area.weaknessKey)}>
            {label('progress.practice', 'Practice this area')}
          </Link>
        </li>)}
      </ul> : <p className="mt-3 text-muted">{label('progress.noWeakness', 'No weak areas recorded yet.')}</p>}
    </section>

    <nav className="flex flex-wrap gap-3" aria-label={label('progress.actions', 'Progress actions')}>
      <Link className="rounded-xl border px-4 py-3 underline" to="/vocabulary/collections">{label('progress.notebook', 'Open notebook')}</Link>
      <Link className="rounded-xl border px-4 py-3 underline" to="/toeic/history">{label('progress.assessments', 'Open assessment history')}</Link>
    </nav>
  </div>;
}
