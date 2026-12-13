import { onlineManager, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Gift } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ListSection } from '@/components/ui/list-section';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { getMissions, isMissionClaimable, postMissionClaim, REWARD_FRESH_MS, type Mission } from './gamification-api';
import { groupMissions, missionAction } from './mission-actions';

const claimKey = ['gamification', 'claim'] as const;
const missionKey = queryKeys.gamification.missions();

function useClaimMission() {
  const client = useApiClient();
  const cache = useQueryClient();
  const activeMissions = () => cache.getQueryCache().find({ queryKey: missionKey });
  const claiming = useIsMutating({ mutationKey: claimKey }) > 0;
  const claim = useMutation({
    onMutate: activeMissions,
    mutationKey: claimKey,
    // Never queue a claim in the background across UTC rollover.
    networkMode: 'always',
    mutationFn: async (mission: Mission) => {
      if (!onlineManager.isOnline() || !isMissionClaimable(mission)) throw new Error('Mission unavailable');
      const receipt = await postMissionClaim(client, mission);
      if (receipt.missionId !== mission.missionId || receipt.periodKey !== mission.periodKey) {
        throw new Error('Mission period changed');
      }
      return receipt;
    },
    onSuccess: async (receipt, _, source) => {
      if (!source || source !== activeMissions()) return;
      await cache.cancelQueries({ queryKey: missionKey });
      if (source !== activeMissions()) return;
      // Keep an acknowledged claim even if the next GET fails. Never patch a new period.
      cache.setQueryData<Mission[]>(missionKey, rows => rows?.map(row =>
        row.missionId === receipt.missionId && row.periodKey === receipt.periodKey
          ? { ...row, claimed: true } : row));
    },
    // Core may already have committed the reward if the response was lost.
    onSettled: (_data, _error, _mission, source) => {
      if (source && source === activeMissions()) void cache.invalidateQueries({ queryKey: queryKeys.gamification.all() });
    },
  });

  function handleClaim(mission: Mission) {
    if (cache.isMutating({ mutationKey: claimKey }) || !onlineManager.isOnline()) return;
    const current = cache.getQueryData<Mission[]>(missionKey)?.find(row =>
      row.missionId === mission.missionId && row.periodKey === mission.periodKey);
    if (!current || !isMissionClaimable(current)) {
      void cache.invalidateQueries({ queryKey: missionKey }, { cancelRefetch: false });
      return;
    }
    claim.mutate(current);
  }

  return { claim, claiming, handleClaim };
}

export function MissionList({ online }: { online: boolean }) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const router = useRouter();
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23',
  }), [i18n.resolvedLanguage]);
  const missions = useQuery({
    queryKey: missionKey,
    queryFn: ({ signal }) => getMissions(client, signal),
    staleTime: REWARD_FRESH_MS,
    refetchOnReconnect: 'always',
  });
  const { claim, claiming, handleClaim } = useClaimMission();
  const retry = () => void missions.refetch({ cancelRefetch: false });
  if (!missions.data) {
    if (!online) return null;
    return missions.isError ? <ErrorState onRetry={retry} /> : <Skeleton className="h-28 w-full" />;
  }
  const { groups, expired } = groupMissions(missions.data);
  return <>
    {online && (expired || missions.isError) ? (
      <AlertBanner tone="warning" message={t(expired ? 'rewards.periodChanged' : 'rewards.refreshFailed')}
        actionLabel={t('common:actions.retry')} onAction={retry} />
    ) : null}
    {!missions.data.length && missions.isSuccess ? <EmptyState title={t('rewards.noMissions')} /> : null}
    {groups.map(({ key, items }) => {
      const ready = key === 'ready';
      const heading = ready ? t('rewards.ready', { count: items.length })
        : key === 'claimed' ? t('rewards.claimedGroup', { count: items.length }) : t(`rewards.periods.${key}`);
      return <ListSection key={key} title={heading}>
        {items.map((mission, index) => {
          const isCurrent = claim.variables?.missionId === mission.missionId && claim.variables.periodKey === mission.periodKey;
          const action = !mission.claimed && !mission.completed ? missionAction(mission.metric) : null;
          const amounts = t('rewards.rewardAmounts', { xp: mission.xpReward, diamonds: mission.diamondReward });
          const end = mission.periodEndsAt ? t('rewards.endsUtc', {
            date: date.format(new Date(mission.periodEndsAt)),
          }) : null;
          return <View key={`${mission.missionId}:${mission.periodKey}`}
            className={cn('gap-2 px-3.5 py-3', ready && 'bg-primary-subtle', index > 0 && 'border-t border-border')}>
            <View className="flex-row items-center gap-2">
              {ready ? <Icon icon={Gift} tone="primary" /> : null}
              {mission.claimed ? <Icon icon={CheckCircle2} tone="success" /> : null}
              <Text className={cn('min-w-0 flex-1 font-semibold', ready && 'text-primary-subtle-foreground')}>
                {mission.title}
              </Text>
            </View>
            {!ready && !mission.claimed ? <View className="flex-row items-center gap-3">
              <ProgressBar className="h-1.5 flex-1" accessibilityLabel={mission.title}
                value={100 * mission.progress / Math.max(1, mission.target)} />
              <Text variant="caption" numeric>{t('rewards.targetProgress', { progress: mission.progress, target: mission.target })}</Text>
            </View> : null}
            <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
              <View className="min-w-[132px] flex-1 gap-1">
                <Text variant="caption" className={cn('font-semibold', ready ? 'text-primary-subtle-foreground' : 'text-foreground')}
                  numeric>{amounts}</Text>
                {ready ? <Text variant="caption">{t(`rewards.periods.${mission.recurrence}`)}</Text> : null}
              </View>
              {ready ? <Button size="sm" className="min-h-11 px-3" disabled={claiming || !online}
                accessibilityLabel={t('rewards.claimMission', { title: mission.title })}
                loading={claim.isPending && isCurrent}
                onPress={() => handleClaim(mission)}>{t('rewards.claim')}</Button>
                : mission.claimed ? <Text variant="caption" accessibilityLiveRegion="polite" className="font-semibold text-success">
                  {t('rewards.claimed')}
                </Text> : action ? <Button variant="ghost" size="sm" className="min-h-11 px-1"
                  labelClassName="text-primary" accessibilityHint={mission.title}
                  rightIcon={<Icon icon={ArrowRight} tone="primary" size="inline" />}
                  onPress={() => router.navigate(action.href)}>{t(action.label)}</Button> : null}
            </View>
            {end && !mission.claimed ? <Text variant="caption" numeric>{end}</Text> : null}
            {claim.isError && isCurrent && !mission.claimed
              ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">{t('rewards.claimFailed')}</Text> : null}
          </View>;
        })}
      </ListSection>;
    })}
  </>;
}
