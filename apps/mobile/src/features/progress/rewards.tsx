import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { Award, CheckCircle2, Gift } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { AppState, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ListSection } from '@/components/ui/list-section';
import { Chip } from '@/components/ui/chip';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { ProgressSummary } from './progress-summary';
import {
  getAchievementBadge, getAchievements, getLedger, getMissions, getRewardSummary, missionPeriods, postMissionClaim,
  type Achievement, type Mission,
} from './gamification-api';

const claimKey = ['gamification', 'claim'] as const;
const panels = ['missions', 'achievements', 'ledger'] as const;
const utcDate = (language?: string) => new Intl.DateTimeFormat(language, {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23',
});

export function Rewards() {
  const client = useApiClient();
  const { t, i18n } = useTranslation('mobile');
  const [panel, setPanel] = useState<typeof panels[number]>('missions');
  const cache = useQueryClient();
  const { data, isError, refetch } = useQuery({
    queryKey: queryKeys.gamification.summary(),
    queryFn: ({ signal }) => getRewardSummary(client, signal),
  });
  useFocusEffect(useCallback(() => {
    // Mission windows and streaks roll over at UTC midnight, even if this tab stays open.
    let timer: ReturnType<typeof setTimeout>;
    function refresh() {
      clearTimeout(timer);
      const next = new Date();
      next.setUTCHours(24, 0, 0, 0);
      timer = setTimeout(refresh, Math.max(1_000, next.getTime() - Date.now()));
      void cache.invalidateQueries({ queryKey: queryKeys.gamification.summary() }, { cancelRefetch: false });
      void cache.invalidateQueries({ queryKey: queryKeys.gamification.missions() }, { cancelRefetch: false });
    }
    refresh();
    const resume = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => {
      clearTimeout(timer);
      resume.remove();
    };
  }, [cache]));
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  return <>
    {data ? <Card className="gap-2">
      <ProgressSummary summary={data} />
      <View className="gap-1.5">
        <View className="flex-row flex-wrap items-center justify-between gap-1.5">
          <Text variant="caption" className="font-semibold text-foreground" numeric>
            {data.maxLevelReached ? t('rewards.maxLevel', { level: data.maxLevel })
              : t('rewards.levelXp', { progress: number.format(data.xpIntoCurrentLevel),
                target: number.format(data.xpIntoCurrentLevel + data.xpToNextLevel) })}
          </Text>
          <Text variant="caption" numeric>{t('rewards.totalXp', { xp: number.format(data.xp) })}</Text>
        </View>
        <ProgressBar accessibilityLabel={t('rewards.xpProgress')} value={data.maxLevelReached ? 100
          : 100 * data.xpIntoCurrentLevel / Math.max(1, data.xpIntoCurrentLevel + data.xpToNextLevel)} />
        {data.nextMilestoneLevel > 0 ? <Text variant="caption" numeric>{t('rewards.milestone', {
          level: data.nextMilestoneLevel, diamonds: number.format(data.nextMilestoneDiamonds),
        })}</Text> : null}
      </View>
      <View className="flex-row flex-wrap justify-between gap-1.5">
        <Text variant="caption" className={cn(data.studiedToday && 'text-success')}>
          {t(data.studiedToday ? 'rewards.studiedToday' : 'rewards.awaitingStudy')}
        </Text>
        <Text variant="caption" numeric>{t('rewards.longestStreak', { days: number.format(data.longestStreak) })}</Text>
      </View>
    </Card> : null}
    {isError ? <ErrorState onRetry={() => void refetch()} /> : !data ? <Skeleton className="h-32 w-full" /> : null}
    <View className="flex-row flex-wrap gap-2">
      {panels.map(value => <Chip key={value} className="min-h-10 px-3" label={t(`rewards.${value}`)}
        selected={panel === value} onPress={() => setPanel(value)} />)}
    </View>
    {panel === 'missions' ? <Missions /> : panel === 'achievements' ? <Achievements /> : <Ledger />}
  </>;
}

function Missions() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const cache = useQueryClient();
  const date = useMemo(() => utcDate(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const missions = useQuery({
    queryKey: queryKeys.gamification.missions(),
    queryFn: ({ signal }) => getMissions(client, signal),
    refetchOnMount: 'always',
  });
  const claiming = useIsMutating({ mutationKey: claimKey }) > 0;
  const activeMissions = () => cache.getQueryCache().find({ queryKey: queryKeys.gamification.missions() });
  const claim = useMutation({
    onMutate: activeMissions,
    mutationKey: claimKey,
    mutationFn: (mission: Mission) => postMissionClaim(client, mission),
    onSuccess: async (result, _, source) => {
      if (!source || source !== activeMissions()) return;
      // Preserve a confirmed claim even if the follow-up GET goes offline.
      // Never apply a previous period's reply to the next day's mission.
      await cache.cancelQueries({ queryKey: queryKeys.gamification.missions() });
      if (source !== activeMissions()) return;
      cache.setQueryData<Mission[]>(queryKeys.gamification.missions(), rows => rows?.map(row =>
        row.missionId === result.missionId && row.periodKey === result.periodKey
          ? { ...row, claimed: true } : row));
    },
    // A response can be lost after Core commits the reward. Reconcile on errors as well.
    onSettled: (_data, _error, _mission, source) => {
      if (source && source === activeMissions()) void cache.invalidateQueries({ queryKey: queryKeys.gamification.all() });
    },
  });
  function handleClaim(mission: Mission) {
    if (cache.isMutating({ mutationKey: claimKey })) return;
    if (mission.periodEndsAt && Date.parse(mission.periodEndsAt) <= Date.now()) {
      void missions.refetch({ cancelRefetch: false });
      return;
    }
    claim.mutate(mission);
  }
  return <>
    {missions.isError ? <ErrorState onRetry={() => void missions.refetch()} /> : null}
    {missions.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {missions.data?.length === 0 ? <EmptyState title={t('rewards.noMissions')} /> : null}
    {missionPeriods.map(period => {
      const group = missions.data?.filter(mission => mission.recurrence === period);
      if (!group?.length) return null;
      return <ListSection key={period} title={t(`rewards.periods.${period}`)}>
        {group.map((mission, index) => {
          const isCurrent = claim.variables?.missionId === mission.missionId && claim.variables.periodKey === mission.periodKey;
          return <View key={`${mission.missionId}:${mission.periodKey}`}
            className={cn('gap-1.5 px-3.5 py-3', index > 0 && 'border-t border-border')}>
            <Text className="font-semibold">{mission.title}</Text>
            <TargetProgress progress={mission.progress} target={mission.target} />
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <View className="min-w-[132px] flex-1 gap-0.5">
                <Text variant="caption" className="font-semibold text-accent" numeric>
                  {t('rewards.rewardAmounts', { xp: mission.xpReward, diamonds: mission.diamondReward })}
                </Text>
                {mission.periodEndsAt && !mission.claimed ? <Text variant="caption">{t('rewards.endsUtc', {
                  date: date.format(new Date(mission.periodEndsAt)),
                })}</Text> : null}
              </View>
              {mission.claimed ? <View className="flex-row items-center gap-1">
                <Icon icon={CheckCircle2} tone="success" size="inline" />
                <Text variant="caption" accessibilityLiveRegion="polite" className="font-semibold text-success">
                  {t('rewards.claimed')}
                </Text>
              </View> : mission.completed ? <Button size="sm" disabled={claiming}
                accessibilityLabel={t('rewards.claimMission', { title: mission.title })}
                leftIcon={<Icon icon={Gift} size="inline" tone="primaryForeground" />}
                loading={claim.isPending && isCurrent}
                onPress={() => handleClaim(mission)}>{t('rewards.claim')}</Button> : null}
            </View>
            {claim.isError && isCurrent && !mission.claimed
              ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">{t('rewards.claimFailed')}</Text> : null}
          </View>;
        })}
      </ListSection>;
    })}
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
  const key = ['gamification-badge', achievement.achievementId, achievement.badgeAssetId] as const;
  const enabled = Boolean(achievement.badgeAssetId && achievement.badgeUrl);
  const { data } = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => getAchievementBadge(client, achievement.achievementId, cache.getQueryData(key), signal),
    enabled,
    retry: false,
  });
  return <View className="h-12 w-12 items-center justify-center overflow-hidden rounded-md bg-muted">
    {data ? <Image source={{ uri: data.uri }} style={{ width: '100%', height: '100%' }}
      cachePolicy="memory" contentFit="contain" /> : <Icon icon={Award} tone={achievement.unlocked ? 'accent' : 'muted'} />}
  </View>;
}

function Achievements() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }), [i18n.resolvedLanguage]);
  const achievements = useQuery({
    queryKey: queryKeys.gamification.achievements(),
    queryFn: ({ signal }) => getAchievements(client, signal),
  });
  return <>
    {achievements.isError ? <ErrorState onRetry={() => void achievements.refetch()} /> : null}
    {achievements.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {achievements.data?.length === 0 ? <EmptyState title={t('rewards.noAchievements')} /> : null}
    {achievements.data?.length ? <ListSection>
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
                {achievement.unlockedAt ? <Text variant="caption">{date.format(new Date(achievement.unlockedAt))}</Text> : null}
              </View>
            </View>
          </View>
          {achievement.description ? <Text variant="caption">{achievement.description}</Text> : null}
          <Text variant="caption">{t(`rewards.metrics.${achievement.metric}`, { defaultValue: t('rewards.achievementProgress') })}</Text>
          <TargetProgress progress={achievement.progress} target={achievement.target} />
          <Text variant="caption" className="font-semibold text-accent" numeric>
            {t('rewards.rewardAmounts', { xp: achievement.xpReward, diamonds: achievement.diamondReward })}
          </Text>
        </View>
      ))}
    </ListSection> : null}
  </>;
}

function Ledger() {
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
    {ledger.isError ? <ErrorState onRetry={() => void (ledger.isFetchNextPageError ? ledger.fetchNextPage() : ledger.refetch())} /> : null}
    {ledger.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {pages && <Text variant="subtitle" numeric>{t('rewards.balance', { balance: balance.format(pages[0].balance) })}</Text>}
    {pages && !items.length ? <EmptyState title={t('rewards.noTransactions')} /> : null}
    {items.length ? <ListSection>
      {items.map((item, index) => <View key={item.id} className={cn(
        'flex-row flex-wrap items-center justify-between gap-3 px-3.5 py-2.5', index > 0 && 'border-t border-border',
      )}>
        <View className="min-w-0 flex-1">
          <Text variant="body">{t(`rewards.transactions.${item.type}`, { defaultValue: t('rewards.transaction') })}</Text>
          <Text variant="caption">{date.format(new Date(item.createdAt))}</Text>
        </View>
        <Text className={cn('font-bold', item.amount > 0 && 'text-success')} numeric>{amount.format(item.amount)}</Text>
      </View>)}
    </ListSection> : null}
    {ledger.hasNextPage && !ledger.isFetchNextPageError ? <Button variant="outline" loading={ledger.isFetchingNextPage}
      disabled={ledger.isFetching} onPress={() => void ledger.fetchNextPage({ cancelRefetch: false })}>{t('rewards.more')}</Button> : null}
  </>;
}
