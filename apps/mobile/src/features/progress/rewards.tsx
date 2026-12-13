import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { ArrowDownLeft, ArrowUpRight, Award, Flame, Gem, LockKeyhole } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { useQueryOnline } from '@/api/use-query-online';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ListSection } from '@/components/ui/list-section';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { levelProgress } from './level-progress';
import { MissionList } from './mission-list';
import {
  getAchievementBadge, getAchievements, getLedger, getRewardSummary, REWARD_FRESH_MS, type Achievement, type RewardSummary,
} from './gamification-api';

const panels = ['missions', 'achievements', 'ledger'] as const;
const utcDay = (time: number) => Math.floor(time / 86_400_000);

function RewardOverview({ data, currentDay, onOpenLedger }: {
  data: RewardSummary;
  currentDay: boolean;
  onOpenLedger: () => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const progress = levelProgress(data);
  return <Card className="gap-2 rounded-md">
    <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <View className="gap-0.5">
        <Text variant="h2" numeric>{t('rewards.level', { level: number.format(data.level) })}</Text>
        {Number.isSafeInteger(data.xp) && data.xp >= 0
          ? <Text variant="caption" numeric>{t('rewards.totalXp', { xp: number.format(data.xp) })}</Text> : null}
      </View>
      <Button size="sm" variant="soft" className="min-h-11 px-3"
        accessibilityLabel={t('rewards.balance', { balance: number.format(data.diamondBalance) })}
        accessibilityHint={t('rewards.openLedger')} onPress={onOpenLedger}
        leftIcon={<Icon icon={Gem} tone="primary" size="inline" />}>
        {number.format(data.diamondBalance)}
      </Button>
    </View>
    {progress ? <>
      <ProgressBar accessibilityLabel={t('rewards.xpProgress')} value={progress.percent} />
      <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <Text variant="caption" className="font-semibold text-foreground" numeric>
          {progress.kind === 'max' ? t('rewards.maxLevel', { level: progress.level })
            : t('rewards.levelXp', { progress: number.format(progress.earned), target: number.format(progress.required) })}
        </Text>
        {progress.kind === 'next' && data.nextMilestoneLevel > 0 ? <Text variant="caption" numeric>{t('rewards.milestone', {
          level: data.nextMilestoneLevel, diamonds: number.format(data.nextMilestoneDiamonds),
        })}</Text> : null}
      </View>
    </> : null}
    <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-border pt-2">
      <View className="flex-row items-center gap-1.5">
        <Icon icon={Flame} tone={data.currentStreak ? 'warning' : 'muted'} size="inline" />
        <Text className="text-sm font-semibold" numeric>{t('rewards.streak', { days: number.format(data.currentStreak) })}</Text>
      </View>
      <Text variant="caption" numeric>{t('rewards.longestStreak', { days: number.format(data.longestStreak) })}</Text>
    </View>
    {currentDay ? <Text variant="caption" className={cn(data.studiedToday && 'text-success')}>
      {t(data.studiedToday ? 'rewards.studiedToday' : 'rewards.awaitingStudy')}
    </Text> : null}
  </Card>;
}

export function Rewards() {
  const client = useApiClient();
  const { t } = useTranslation(['mobile', 'common']);
  const online = useQueryOnline();
  const [today, setToday] = useState(() => utcDay(Date.now()));
  const [panel, setPanel] = useState<typeof panels[number]>('missions');
  const cache = useQueryClient();
  const { data, dataUpdatedAt, isError, refetch } = useQuery({
    queryKey: queryKeys.gamification.summary(),
    queryFn: ({ signal }) => getRewardSummary(client, signal),
    staleTime: REWARD_FRESH_MS,
    refetchOnReconnect: 'always',
  });
  useFocusEffect(useCallback(() => {
    // Mission windows and streaks roll over at UTC midnight, even if this tab stays open.
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      // Hide yesterday's completion and claim buttons even if a refetch is offline.
      const day = utcDay(Date.now());
      setToday(day);
      const next = new Date();
      next.setUTCHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1_000, next.getTime() - Date.now()));
      // A recent Home response is valid here too, except across UTC midnight.
      // Study submissions and claims explicitly invalidate these shared keys.
      for (const queryKey of [queryKeys.gamification.summary(), queryKeys.gamification.missions()]) {
        const entry = cache.getQueryCache().find({ queryKey });
        if (entry && (utcDay(entry.state.dataUpdatedAt) !== day || entry.isStaleByTime(REWARD_FRESH_MS))) {
          void cache.invalidateQueries({ queryKey }, { cancelRefetch: false });
        }
      }
    }
    refresh();
    const resume = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => {
      clearTimeout(timer);
      resume.remove();
    };
  }, [cache]));
  const currentDay = utcDay(dataUpdatedAt) === today;
  return <>
    {!online ? <AlertBanner tone="warning" message={t('rewards.offline')} />
      : isError ? <AlertBanner tone="warning" message={t('rewards.refreshFailed')}
          actionLabel={t('common:actions.retry')} onAction={() => void refetch({ cancelRefetch: false })} /> : null}
    {data ? <RewardOverview data={data} currentDay={currentDay} onOpenLedger={() => setPanel('ledger')} />
      : online && !isError ? <Skeleton className="h-32 w-full" /> : null}
    <View className="flex-row items-stretch gap-1 rounded-md bg-muted p-1">
      {panels.map(value => <Button key={value} size="sm" variant="ghost"
        className={cn('min-h-11 flex-1 px-1', panel === value && 'bg-surface')}
        labelClassName={panel === value ? 'text-primary' : 'text-muted-foreground'}
        accessibilityState={{ selected: panel === value }} onPress={() => setPanel(value)}>
        {t(`rewards.${value}`)}
      </Button>)}
    </View>
    {panel === 'missions' ? <MissionList online={online} />
      : panel === 'achievements' ? <Achievements online={online} /> : <Ledger online={online} />}
  </>;
}

function TargetProgress({ progress, target }: { progress: number; target: number }) {
  const { t } = useTranslation('mobile');
  const label = t('rewards.targetProgress', { progress, target });
  return <View className="flex-row items-center gap-3">
    <ProgressBar className="h-1.5 flex-1" tone={progress >= target ? 'success' : 'primary'}
      accessibilityLabel={label} value={100 * progress / Math.max(1, target)} />
    <Text variant="caption" numeric>{label}</Text>
  </View>;
}

function AchievementBadge({ achievement }: { achievement: Achievement }) {
  const client = useApiClient();
  const cache = useQueryClient();
  const key = [...queryKeys.mediaWarmup(), 'gamification-badge', achievement.achievementId, achievement.badgeAssetId] as const;
  const enabled = Boolean(achievement.unlocked && achievement.badgeAssetId && achievement.badgeUrl);
  const { data } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getAchievementBadge(client, achievement.achievementId, cache.getQueryData(key), signal),
    enabled,
    retry: false,
  });
  return <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-md bg-muted">
    {enabled && data ? <Image source={{ uri: data.uri }} style={{ width: '100%', height: '100%' }}
      cachePolicy="memory" contentFit="contain" /> : <Icon icon={achievement.unlocked ? Award : LockKeyhole} tone={achievement.unlocked ? 'accent' : 'muted'} />}
  </View>;
}

function Achievements({ online }: { online: boolean }) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }), [i18n.resolvedLanguage]);
  const achievements = useQuery({
    queryKey: queryKeys.gamification.achievements(),
    queryFn: ({ signal }) => getAchievements(client, signal),
  });
  return <>
    {online && achievements.isError ? <ErrorState onRetry={() => void achievements.refetch()} /> : null}
    {online && achievements.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {online && achievements.isSuccess && achievements.data?.length === 0 ? <EmptyState title={t('rewards.noAchievements')} /> : null}
    {achievements.data?.length ? <ListSection title={t('rewards.unlockedCount', {
      unlocked: achievements.data.filter(item => item.unlocked).length, total: achievements.data.length,
    })}>
      {achievements.data.map((achievement, index) => (
        <View key={achievement.achievementId} className={cn('gap-1.5 px-3.5 py-3', index > 0 && 'border-t border-border')}>
          <View className="flex-row items-center gap-3">
            <AchievementBadge achievement={achievement} />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="font-semibold">{achievement.title}</Text>
              <View className="flex-row flex-wrap gap-1.5">
                <Text variant="caption" className={cn(achievement.unlocked && 'text-success')}>
                  {achievement.unlocked ? t('rewards.unlocked') : t('rewards.inProgress')}
                </Text>
                {achievement.unlocked && achievement.unlockedAt && Number.isFinite(Date.parse(achievement.unlockedAt)) ? <Text variant="caption">{date.format(new Date(achievement.unlockedAt))}</Text> : null}
              </View>
            </View>
          </View>
          {achievement.description ? <Text variant="caption">{achievement.description}</Text> : null}
          <Text variant="caption">{t(`rewards.metrics.${achievement.metric}`, { defaultValue: t('rewards.achievementProgress') })}</Text>
          {!achievement.unlocked ? <TargetProgress progress={achievement.progress} target={achievement.target} /> : null}
          <Text variant="caption" className="font-semibold text-accent" numeric>
            {t('rewards.rewardAmounts', { xp: achievement.xpReward, diamonds: achievement.diamondReward })}
          </Text>
        </View>
      ))}
    </ListSection> : null}
  </>;
}

function Ledger({ online }: { online: boolean }) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const { date, amount, balance } = useMemo(() => ({
    date: new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }),
    amount: new Intl.NumberFormat(i18n.resolvedLanguage, { signDisplay: 'exceptZero' }),
    balance: new Intl.NumberFormat(i18n.resolvedLanguage),
  }), [i18n.resolvedLanguage]);
  const ledger = useInfiniteQuery({
    queryKey: queryKeys.gamification.ledger(),
    queryFn: ({ pageParam, signal }) => getLedger(client, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const pages = ledger.data?.pages;
  const items = useMemo(() => [
    ...new Map(pages?.flatMap(page => page.items).map(item => [item.id, item])).values(),
  ], [pages]);
  return <>
    {online && ledger.isError && !ledger.isFetchNextPageError ? <ErrorState onRetry={() => void ledger.refetch()} /> : null}
    {online && ledger.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {pages && <Text variant="subtitle" numeric>{t('rewards.balance', { balance: balance.format(pages[0].balance) })}</Text>}
    {online && ledger.isSuccess && pages && !items.length ? <EmptyState title={t('rewards.noTransactions')} /> : null}
    {items.length ? <ListSection>
      {items.map((item, index) => <View key={item.id} className={cn(
        'flex-row flex-wrap items-center justify-between gap-3 px-3.5 py-2.5', index > 0 && 'border-t border-border',
      )}>
        <Icon icon={item.amount >= 0 ? ArrowDownLeft : ArrowUpRight} size="inline" tone={item.amount > 0 ? 'success' : 'muted'} />
        <View className="min-w-0 flex-1">
          <Text variant="body">{t(`rewards.transactions.${item.type}`, { defaultValue: t('rewards.transaction') })}</Text>
          {Number.isFinite(Date.parse(item.createdAt)) ? <Text variant="caption">{date.format(new Date(item.createdAt))}</Text> : null}
        </View>
        <Text className={cn('font-bold', item.amount > 0 && 'text-success')} numeric>{amount.format(item.amount)}</Text>
      </View>)}
    </ListSection> : null}
    {online && ledger.isFetchNextPageError ? <ErrorState onRetry={() => void ledger.fetchNextPage({ cancelRefetch: false })} /> : null}
    {online && ledger.hasNextPage && !ledger.isFetchNextPageError ? <Button variant="outline" loading={ledger.isFetchingNextPage}
      disabled={ledger.isFetching} onPress={() => void ledger.fetchNextPage({ cancelRefetch: false })}>{t('rewards.more')}</Button> : null}
  </>;
}
