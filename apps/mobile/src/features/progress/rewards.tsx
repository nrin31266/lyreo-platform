import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useFocusEffect } from 'expo-router';
import { Award } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { ProgressSummary } from './progress-summary';
import {
  getAchievementBadge, getAchievements, getLedger, getMissions, getRewardSummary, missionPeriods, postMissionClaim,
  type Achievement, type Mission,
} from './gamification-api';

const panels = ['missions', 'achievements', 'ledger'] as const;
const utcDate = (language?: string) => new Intl.DateTimeFormat(language, {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23',
});

export function Rewards() {
  const client = useApiClient();
  const { t, i18n } = useTranslation('mobile');
  const [panel, setPanel] = useState<typeof panels[number]>('missions');
  const { data, isError, refetch } = useQuery({
    queryKey: queryKeys.gamification.summary(),
    queryFn: ({ signal }) => getRewardSummary(client, signal),
  });
  useFocusEffect(useCallback(() => { void refetch(); }, [refetch]));
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  return <>
    {data ? <Card className="gap-3">
      <ProgressSummary summary={data} />
      <View className="gap-1.5">
        <Text variant="caption" numeric>{data.maxLevelReached ? t('rewards.maxLevel', { level: data.maxLevel })
          : t('rewards.levelXp', { progress: number.format(data.xpIntoCurrentLevel),
            target: number.format(data.xpIntoCurrentLevel + data.xpToNextLevel) })}</Text>
        <ProgressBar accessibilityLabel={t('rewards.xpProgress')} value={data.maxLevelReached ? 100
          : 100 * data.xpIntoCurrentLevel / Math.max(1, data.xpIntoCurrentLevel + data.xpToNextLevel)} />
        <Text variant="caption" numeric>{t('rewards.totalXp', { xp: number.format(data.xp) })}</Text>
        {data.nextMilestoneLevel > 0 ? <Text variant="caption" numeric>{t('rewards.milestone', {
          level: data.nextMilestoneLevel, diamonds: number.format(data.nextMilestoneDiamonds),
        })}</Text> : null}
      </View>
      <Text variant="caption">{t(data.studiedToday ? 'rewards.studiedToday' : 'rewards.awaitingStudy')}</Text>
      <Text variant="caption" numeric>{t('rewards.longestStreak', { days: number.format(data.longestStreak) })}</Text>
    </Card> : null}
    {isError ? <ErrorState onRetry={() => void refetch()} /> : !data ? <Skeleton className="h-32 w-full" /> : null}
    <SegmentedControl value={panel} onValueChange={setPanel} accessibilityLabel={t('rewards.title')}
      options={panels.map(value => ({ value, label: t(`rewards.${value}`) }))} />
    {panel === 'missions' ? <Missions /> : panel === 'achievements' ? <Achievements /> : <Ledger />}
  </>;
}

function Missions() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const cache = useQueryClient();
  const date = utcDate(i18n.resolvedLanguage);
  const missions = useQuery({
    queryKey: queryKeys.gamification.missions(),
    queryFn: ({ signal }) => getMissions(client, signal),
    refetchOnMount: 'always',
  });
  const inFlight = useRef(false);
  const claim = useMutation({
    mutationFn: (mission: Mission) => postMissionClaim(client, mission),
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
    onError: () => cache.invalidateQueries({ queryKey: queryKeys.gamification.missions() }),
  });
  async function handleClaim(mission: Mission) {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      await claim.mutateAsync(mission);
    } catch {
      // Display the mutation's retryable error on this mission.
    } finally {
      inFlight.current = false;
    }
  }
  return <>
    {missions.isError ? <ErrorState onRetry={() => void missions.refetch()} /> : null}
    {missions.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {missions.data?.length === 0 ? <EmptyState title={t('rewards.noMissions')} /> : null}
    {missionPeriods.map(period => {
      const group = missions.data?.filter(mission => mission.recurrence === period);
      if (!group?.length) return null;
      return <View key={period} className="gap-2.5">
        <SectionHeader title={t(`rewards.periods.${period}`)} />
        {group.map(mission => (
          <Card key={`${mission.missionId}:${mission.periodKey}`} className="gap-2">
            <Text variant="h3">{mission.title}</Text>
            <TargetProgress progress={mission.progress} target={mission.target} />
            {mission.periodEndsAt ? <Text variant="caption">{t('rewards.endsUtc', {
              date: date.format(new Date(mission.periodEndsAt)),
            })}</Text> : null}
            <Text variant="caption">{t('rewards.rewardAmounts', { xp: mission.xpReward, diamonds: mission.diamondReward })}</Text>
            {mission.claimed ? <Text variant="caption" className="font-semibold text-success">{t('rewards.claimed')}</Text>
              : mission.completed ? <Button size="sm" disabled={claim.isPending}
                loading={claim.isPending && claim.variables?.missionId === mission.missionId}
                onPress={() => void handleClaim(mission)}>{t('rewards.claim')}</Button> : null}
            {claim.isError && claim.variables?.missionId === mission.missionId && !mission.claimed
              ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">{t('rewards.claimFailed')}</Text> : null}
          </Card>
        ))}
      </View>;
    })}
  </>;
}

function TargetProgress({ progress, target }: { progress: number; target: number }) {
  const { t } = useTranslation('mobile');
  const label = t('rewards.targetProgress', { progress, target });
  return <View className="gap-1">
    <ProgressBar accessibilityLabel={label} value={100 * progress / Math.max(1, target)} />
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
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' });
  const achievements = useQuery({
    queryKey: queryKeys.gamification.achievements(),
    queryFn: ({ signal }) => getAchievements(client, signal),
  });
  return <>
    {achievements.isError ? <ErrorState onRetry={() => void achievements.refetch()} /> : null}
    {achievements.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {achievements.data?.length === 0 ? <EmptyState title={t('rewards.noAchievements')} /> : null}
    {achievements.data?.map(achievement => (
      <Card key={achievement.achievementId} className="gap-2">
        <View className="flex-row items-center gap-3">
          <AchievementBadge achievement={achievement} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="h3">{achievement.title}</Text>
            <Text variant="caption">{achievement.unlocked ? t('rewards.unlocked') : t('rewards.inProgress')}</Text>
          </View>
        </View>
        {achievement.description ? <Text variant="caption">{achievement.description}</Text> : null}
        <Text variant="caption">{t(`rewards.metrics.${achievement.metric}`, { defaultValue: t('rewards.achievementProgress') })}</Text>
        <TargetProgress progress={achievement.progress} target={achievement.target} />
        {achievement.unlockedAt ? <Text variant="caption">{date.format(new Date(achievement.unlockedAt))}</Text> : null}
        <Text variant="caption">{t('rewards.rewardAmounts', { xp: achievement.xpReward, diamonds: achievement.diamondReward })}</Text>
      </Card>
    ))}
  </>;
}

function Ledger() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' });
  const amount = new Intl.NumberFormat(i18n.resolvedLanguage, { signDisplay: 'exceptZero' });
  const balance = new Intl.NumberFormat(i18n.resolvedLanguage);
  const ledger = useInfiniteQuery({
    queryKey: queryKeys.gamification.ledger(),
    queryFn: ({ pageParam, signal }) => getLedger(client, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const pages = ledger.data?.pages;
  const items = [...new Map(pages?.flatMap(page => page.items).map(item => [item.id, item])).values()];
  return <>
    {ledger.isError ? <ErrorState onRetry={() => void (ledger.isFetchNextPageError ? ledger.fetchNextPage() : ledger.refetch())} /> : null}
    {ledger.isPending ? <Skeleton className="h-28 w-full" /> : null}
    {pages && <Text variant="subtitle" numeric>{t('rewards.balance', { balance: balance.format(pages[0].balance) })}</Text>}
    {pages && !items.length ? <EmptyState title={t('rewards.noTransactions')} /> : null}
    {items.length ? <Card className="gap-0">
      {items.map(item => <View key={item.id} className="flex-row items-center justify-between gap-3 border-b border-border py-2.5">
        <View className="min-w-0 flex-1">
          <Text variant="body">{t(`rewards.transactions.${item.type}`, { defaultValue: t('rewards.transaction') })}</Text>
          <Text variant="caption">{date.format(new Date(item.createdAt))}</Text>
        </View>
        <Text variant="subtitle" numeric>{amount.format(item.amount)}</Text>
      </View>)}
    </Card> : null}
    {ledger.hasNextPage && !ledger.isFetchNextPageError ? <Button variant="outline" loading={ledger.isFetchingNextPage}
      disabled={ledger.isFetching} onPress={() => void ledger.fetchNextPage({ cancelRefetch: false })}>{t('rewards.more')}</Button> : null}
  </>;
}
