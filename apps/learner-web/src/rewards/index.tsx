import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';

type Summary = { level: number; xp: number; xpIntoCurrentLevel: number; xpToNextLevel: number; xpPerLevel: number; diamondBalance: number; currentStreak: number; longestStreak: number; studiedToday: boolean; maxLevelReached: boolean };
type Mission = { missionId: string; title: string; recurrence: string; target: number; progress: number; completed: boolean; claimed: boolean; xpReward: number; diamondReward: number; periodKey: string; periodEndsAt: string | null };
type Achievement = { achievementId: string; title: string; description: string | null; target: number; progress: number; unlocked: boolean; xpReward: number; diamondReward: number };
type Ledger = { balance: number; items: { id: string; type: string; amount: number; createdAt: string; reason?: string }[] };

export function Component() {
  const { api } = useLearner();
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const summary = useQuery({ queryKey: ['gamification', 'summary'], queryFn: ({ signal }) => api.request<Summary>('/api/v1/gamification/summary', { signal }) });
  const missions = useQuery({ queryKey: ['gamification', 'missions'], queryFn: ({ signal }) => api.request<Mission[]>('/api/v1/gamification/missions', { signal }) });
  const achievements = useQuery({ queryKey: ['gamification', 'achievements'], queryFn: ({ signal }) => api.request<Achievement[]>('/api/v1/gamification/achievements', { signal }) });
  const ledger = useQuery({ queryKey: ['gamification', 'ledger'], queryFn: ({ signal }) => api.request<Ledger>('/api/v1/gamification/ledger?page=0&size=20', { signal }) });
  const claim = useMutation({ mutationFn: (mission: Mission) => api.request(`/api/v1/gamification/missions/${encodeURIComponent(mission.missionId)}/claim`, { method: 'POST', idempotencyKey: `mission:${mission.missionId}:${mission.periodKey}` }), onSuccess: () => { void client.invalidateQueries({ queryKey: ['gamification'] }); } });
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  if (summary.error && !summary.data) return <RequestError error={summary.error} retry={() => void summary.refetch()} />;
  const value = summary.data;
  const levelPercent = value && value.xpPerLevel > 0 ? Math.min(100, Math.round(value.xpIntoCurrentLevel / value.xpPerLevel * 100)) : 0;

  return <div className="mx-auto max-w-6xl space-y-8 p-6">
    <header className="page-heading"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="eyebrow">{t('rewardsWeb.eyebrow', 'Rewards')}</p><h1>{t('rewardsWeb.title', 'Your learning rewards')}</h1><p>{t('rewardsWeb.subtitle', 'Track steady progress, missions and achievements from server-verified activity.')}</p></div><Link className="underline" to="/shop">{t('shop.title')}</Link></div></header>
    <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={t('rewardsWeb.summary', 'Reward summary')}>
      <Metric label={t('rewardsWeb.level', 'Level')} value={value ? number.format(value.level) : '—'} />
      <Metric label={t('rewardsWeb.diamonds', 'Diamonds')} value={value ? number.format(value.diamondBalance) : '—'} />
      <Metric label={t('rewardsWeb.streak', 'Current streak')} value={value ? `${number.format(value.currentStreak)} ${t('rewardsWeb.days', 'days')}` : '—'} />
      <Metric label={t('rewardsWeb.xp', 'XP')} value={value ? number.format(value.xp) : '—'} />
    </section>
    {value && <section className="rounded-2xl border border-border bg-surface p-5"><div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{t('rewardsWeb.nextLevel', 'Next level')}</h2><span className="text-sm text-muted">{value.maxLevelReached ? t('rewardsWeb.max', 'Maximum level') : `${number.format(value.xpToNextLevel)} ${t('rewardsWeb.xpRemaining', 'XP remaining')}`}</span></div><div className="mt-3 h-3 overflow-hidden rounded-full bg-muted-surface" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={levelPercent}><div className="h-full rounded-full bg-primary" style={{ width: `${levelPercent}%` }} /></div></section>}
    <section aria-labelledby="missions-title"><div className="mb-3 flex items-center justify-between gap-3"><h2 id="missions-title" className="text-xl font-semibold">{t('rewardsWeb.missions', 'Missions')}</h2><span className="text-sm text-muted">{missions.data?.length ?? 0}</span></div>{missions.error ? <RequestError error={missions.error} retry={() => void missions.refetch()} /> : <div className="grid gap-3 md:grid-cols-2">{(missions.data ?? []).map(item => <article key={`${item.missionId}:${item.periodKey}`} className="rounded-xl border border-border bg-surface p-4"><div className="flex items-start justify-between gap-3"><div><h3 className="font-semibold">{item.title}</h3><p className="text-sm text-muted">{item.recurrence} · {item.progress}/{item.target}</p></div><span className="text-sm text-primary">+{item.diamondReward} ♦</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-muted-surface"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, item.target ? item.progress / item.target * 100 : 0)}%` }} /></div>{item.completed && !item.claimed && <Button className="mt-3" disabled={claim.isPending} onClick={() => claim.mutate(item)}>{t('rewardsWeb.claim', 'Claim reward')}</Button>}{item.claimed && <p className="mt-3 text-sm text-muted">{t('rewardsWeb.claimed', 'Claimed')}</p>}</article>)}</div>}</section>
    <section aria-labelledby="achievement-title"><h2 id="achievement-title" className="mb-3 text-xl font-semibold">{t('rewardsWeb.achievements', 'Achievements')}</h2>{achievements.error ? <RequestError error={achievements.error} retry={() => void achievements.refetch()} /> : <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(achievements.data ?? []).map(item => <article key={item.achievementId} className="rounded-xl border border-border bg-surface p-4"><h3 className="font-semibold">{item.title}</h3><p className="mt-1 text-sm text-muted">{item.description || `${item.progress}/${item.target}`}</p><p className="mt-3 text-sm">{item.unlocked ? t('rewardsWeb.unlocked', 'Unlocked') : `${item.progress}/${item.target}`}</p></article>)}</div>}</section>
    <section aria-labelledby="ledger-title"><h2 id="ledger-title" className="mb-3 text-xl font-semibold">{t('rewardsWeb.ledger', 'Diamond ledger')}</h2>{ledger.error ? <RequestError error={ledger.error} retry={() => void ledger.refetch()} /> : <div className="rounded-xl border border-border bg-surface p-4"><p className="text-sm text-muted">{t('rewardsWeb.balance', 'Current balance')}</p><strong className="text-2xl">{number.format(ledger.data?.balance ?? value?.diamondBalance ?? 0)} ♦</strong>{ledger.data?.items?.length ? <ul className="mt-4 divide-y divide-border">{ledger.data.items.map(item => <li key={item.id} className="flex justify-between gap-3 py-3"><span>{item.reason || item.type}</span><strong className={item.amount < 0 ? 'text-danger' : 'text-primary'}>{item.amount > 0 ? '+' : ''}{number.format(item.amount)}</strong></li>)}</ul> : <p className="mt-3 text-sm text-muted">{t('rewardsWeb.noLedger', 'No diamond transactions yet.')}</p>}</div>}</section>
  </div>;
}
function Metric({ label, value }: { label: string; value: string }) { return <article className="rounded-xl border border-border bg-surface p-5"><p className="text-sm text-muted">{label}</p><strong className="text-2xl">{value}</strong></article>; }
