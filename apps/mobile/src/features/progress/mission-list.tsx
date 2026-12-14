import { onlineManager, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowRight, CheckCircle2, Gem, Gift, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { UnderlineTabs, type UnderlineTabOption } from '@/components/ui/underline-tabs';
import { cn } from '@/lib/utils';
import {
  getMissions, isMissionClaimable, isMissionCurrent, missionPeriods, postMissionClaim, REWARD_FRESH_MS,
  type Mission,
} from './gamification-api';
import { groupMissions, missionAction } from './mission-actions';

type MissionPeriod = typeof missionPeriods[number];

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
      cache.setQueryData<Mission[]>(missionKey, rows => rows?.map(row =>
        row.missionId === receipt.missionId && row.periodKey === receipt.periodKey
          ? { ...row, claimed: true } : row));
    },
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

export function RewardPills({ xp, diamonds }: { xp: number; diamonds: number }) {
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      {xp > 0 ? (
        <View className="flex-row items-center gap-1 rounded-full bg-warning-subtle px-2 py-0.5">
          <Icon icon={Zap} size={12} tone="warning" accessible={false} />
          <Text variant="caption" className="font-semibold text-warning-subtle-foreground" numeric>
            +{xp} XP
          </Text>
        </View>
      ) : null}
      {diamonds > 0 ? (
        <View className="flex-row items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5">
          <Icon icon={Gem} size={12} tone="primary" accessible={false} />
          <Text variant="caption" className="font-semibold text-primary-subtle-foreground" numeric>
            +{diamonds}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function MissionList({ online, onNavigate }: { online: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const router = useRouter();
  const [selectedPeriod, setSelectedPeriod] = useState<MissionPeriod | null>(null);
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
    return missions.isError ? <ErrorState onRetry={retry} /> : <Skeleton className="h-28 w-full rounded-2xl" />;
  }

  const now = Date.now();
  const currentMissions = missions.data.filter((item) => isMissionCurrent(item, now));
  const expired = currentMissions.length !== missions.data.length;
  const hasDaily = currentMissions.some((item) => item.recurrence === 'DAILY');
  const hasWeekly = currentMissions.some((item) => item.recurrence === 'WEEKLY');
  const hasOneTime = currentMissions.some((item) => item.recurrence === 'ONE_TIME');

  const visiblePeriods: MissionPeriod[] = hasOneTime
    ? ['DAILY', 'WEEKLY', 'ONE_TIME']
    : ['DAILY', 'WEEKLY'];
  const defaultPeriod: MissionPeriod = !hasDaily && !hasWeekly && hasOneTime ? 'ONE_TIME' : 'DAILY';
  const activePeriod = selectedPeriod && visiblePeriods.includes(selectedPeriod) ? selectedPeriod : defaultPeriod;

  const periodOptions: UnderlineTabOption<MissionPeriod>[] = visiblePeriods.map((period) => ({
    value: period,
    label: t(`rewards.periods.${period}`),
    badge: currentMissions.filter((item) => item.recurrence === period && isMissionClaimable(item, now)).length,
  }));

  const { groups } = groupMissions(
    currentMissions.filter((item) => item.recurrence === activePeriod),
    now,
  );

  return (
    <View className="gap-3">
      {online && (expired || missions.isError) ? (
        <AlertBanner
          tone="warning"
          message={t(expired ? 'rewards.periodChanged' : 'rewards.refreshFailed')}
          actionLabel={t('common:actions.retry')}
          onAction={retry}
        />
      ) : null}
      <UnderlineTabs
        value={activePeriod}
        options={periodOptions}
        onValueChange={setSelectedPeriod}
        accessibilityLabel={t('rewards.missions')}
      />
      {groups.length === 0 ? <EmptyState title={t('rewards.noMissions')} /> : null}
      {groups.map(({ key, items }) => {
        const ready = key === 'ready';
        const showHeader = ready || key === 'claimed';
        const heading = ready
          ? t('rewards.ready', { count: items.length })
          : key === 'claimed'
            ? t('rewards.claimedGroup', { count: items.length })
            : t(`rewards.periods.${key}`);
        return (
          <View key={key} className="gap-2">
            {showHeader ? <SectionHeader title={heading} /> : null}
            <View className="gap-2.5">
              {items.map((mission) => {
                const isCurrent = claim.variables?.missionId === mission.missionId && claim.variables.periodKey === mission.periodKey;
                const action = !mission.claimed && !mission.completed ? missionAction(mission.metric) : null;
                return (
                  <View
                    key={`${mission.missionId}:${mission.periodKey}`}
                    className={cn(
                      'gap-2.5 rounded-2xl border p-3.5',
                      ready
                        ? 'border-primary/40 bg-primary-subtle/25'
                        : 'border-border/70 bg-surface',
                    )}
                  >
                    <View className="flex-row items-center gap-2">
                      {ready ? <Icon icon={Gift} tone="primary" size="inline" /> : null}
                      {mission.claimed ? <Icon icon={CheckCircle2} tone="success" size="inline" /> : null}
                      <Text className="min-w-0 flex-1 font-semibold" numberOfLines={2}>
                        {mission.title}
                      </Text>
                      {!ready && !mission.claimed ? (
                        <Text variant="caption" className="font-medium text-muted-foreground" numeric>
                          {t('rewards.targetProgress', { progress: mission.progress, target: mission.target })}
                        </Text>
                      ) : null}
                    </View>

                    {!ready && !mission.claimed ? (
                      <ProgressBar
                        className="h-1.5"
                        accessibilityLabel={mission.title}
                        value={100 * mission.progress / Math.max(1, mission.target)}
                      />
                    ) : null}

                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      <RewardPills xp={mission.xpReward} diamonds={mission.diamondReward} />
                      {ready ? (
                        <Button
                          size="sm"
                          className="min-h-10 px-3"
                          disabled={claiming || !online}
                          accessibilityLabel={t('rewards.claimMission', { title: mission.title })}
                          loading={claim.isPending && isCurrent}
                          onPress={() => handleClaim(mission)}
                        >
                          {t('rewards.claim')}
                        </Button>
                      ) : mission.claimed ? (
                        <Text variant="caption" accessibilityLiveRegion="polite" className="font-semibold text-success">
                          {t('rewards.claimed')}
                        </Text>
                      ) : action ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="min-h-10 px-1"
                          labelClassName="text-primary"
                          accessibilityHint={mission.title}
                          rightIcon={<Icon icon={ArrowRight} tone="primary" size="inline" />}
                          onPress={() => {
                            onNavigate?.();
                            router.navigate(action.href);
                          }}
                        >
                          {t(action.label)}
                        </Button>
                      ) : null}
                    </View>

                    {claim.isError && isCurrent && !mission.claimed ? (
                      <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">
                        {t('rewards.claimFailed')}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}
