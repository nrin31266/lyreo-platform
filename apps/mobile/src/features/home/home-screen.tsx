import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { ChevronRight, Clock3, Layers, Route } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { HomeTopBar } from '@/components/navigation/home-top-bar';
import { AdaptiveSplit } from '@/components/ui/adaptive-split';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { curriculumContinue } from '@/features/curriculum/curriculum-api';
import { useCurriculumLauncher } from '@/features/curriculum/use-curriculum-launcher';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { ONBOARDING_GOALS } from '@/features/onboarding/validation';
import { getRewardSummary } from '@/features/progress/gamification-api';
import { QuickMissionsSheet } from '@/features/progress/quick-missions-sheet';
import { formatCompactStudyMinutes } from '@/features/study-time/study-window';
import { useTodayStudyMinutes } from '@/features/study-time/use-today-study-minutes';
import { useVocabularyDueSummary } from '@/features/vocabulary/collections-queries';
import { useVocabularyPack, useVocabularyPacks } from '@/features/vocabulary/study-queries';
import { APP_ROUTES, buildCurriculumPathRoute, buildVocabularyDueRoute } from '@/navigation/routes';
import { DailyWord, HomeMissions, useHomeDay } from './home-highlights';
import { LessonJacket, StarterJacket } from './home-studio';
import { HomeLevel, type HomeWeaknessItem, HomeWeaknessCard, type HomeWeekStats, HomeWeekSummary } from './home-today';

type HomeAnalyticsOverview = {
  hasHistory: boolean;
  today?: { studySeconds?: number };
  week: HomeWeekStats;
  weaknesses?: HomeWeaknessItem[];
};

export function HomeScreen() {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const focused = useIsFocused();
  const client = useApiClient();
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const name = profile?.displayName?.trim()
    || (gate?.status === 'ready' ? gate.me.displayName?.trim() : undefined);
  const [missionsOpen, setMissionsOpen] = useState(false);

  const gamification = useQuery({
    subscribed: focused,
    queryKey: queryKeys.gamification.summary(),
    queryFn: ({ signal }) => getRewardSummary(client, signal),
  });
  const continuation = useQuery({ ...curriculumContinue(client), subscribed: focused });
  const next = continuation.data?.hasNext ? continuation.data : null;
  const launcher = useCurriculumLauncher();
  const due = useVocabularyDueSummary();
  const day = useHomeDay();
  const packs = useVocabularyPacks('preview');
  const { isPlus, getFeature, isError: entitlementError, isLoading: entitlementPending } = useEntitlements({ subscribed: focused });
  const available = (packs.data ?? []).filter((candidate) => !candidate.locked && candidate.entryCount > 0
    && (candidate.accessMode === 'PUBLIC' || (candidate.accessMode === 'FEATURE' && candidate.requiredFeatureKey
      && !entitlementPending && !entitlementError && getFeature(candidate.requiredFeatureKey)?.granted)));
  const pack = available.find((candidate) => candidate.completedEntries > 0 && candidate.completedEntries < candidate.entryCount) ?? available[0];
  const packDetails = useVocabularyPack(pack?.id ?? null, pack?.accessMode === 'PUBLIC' ? 'preview' : 'study');
  const wordPack = !packs.isError && !packs.isPaused && !packDetails.isError && !packDetails.isPaused
    && pack && packDetails.data?.pack?.id === pack.id && !packDetails.data.pack.locked
    && packDetails.data.pack.accessMode === pack.accessMode
    && packDetails.data.pack.requiredFeatureKey === pack.requiredFeatureKey
    && !(pack.accessMode === 'FEATURE' && !packDetails.data && (packs.isPending || packDetails.isPending))
    ? packDetails.data
    : undefined;

  const analytics = useQuery({
    subscribed: focused,
    queryKey: queryKeys.analytics.overview(),
    queryFn: ({ signal }) => client.request<HomeAnalyticsOverview>('/api/v1/analytics/overview', { signal }),
  });

  const dueTotal = due.data?.total ?? 0;
  const reviewFirst = continuation.isSuccess && !continuation.isPaused && !next
    && due.isSuccess && !due.isPaused && dueTotal > 0;
  const summary = gamification.data;
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const { fontScale, width } = useWindowDimensions();
  const stackActions = fontScale >= 1.3 || width < 360;

  const goal = ONBOARDING_GOALS.find((value) => value === profile?.goal && value !== 'UNDECIDED');
  const goalLabel = goal === 'TOEIC' ? goal : goal ? t(`onboarding.goals.${goal}`) : undefined;
  const level = profile?.currentLevel?.match(/^[ABC][12]$/)?.[0];
  const statusLabel = [goalLabel, level].filter(Boolean).join(' · ');

  const needsStarter = Boolean(
    goal
    && profile?.starterSuggestion?.topic === goal
    && continuation.isSuccess
    && !continuation.isPaused
    && !next
    && !due.isLoading
    && !reviewFirst,
  );
  const starterTopic = needsStarter && analytics.isSuccess && !analytics.isPaused && analytics.data.hasHistory === false
    ? goal
    : undefined;

  const launchError = next && launcher.errorItemId === next.itemId ? launcher.error : null;
  const forbidden = launchError instanceof ApiError && launchError.kind === 'forbidden' ? launchError : null;

  const localMinutes = useTodayStudyMinutes();
  const serverMinutes = analytics.data?.today?.studySeconds != null
    ? Math.floor(analytics.data.today.studySeconds / 60)
    : null;
  const todayMinutes = localMinutes == null && serverMinutes == null
    ? null
    : Math.max(localMinutes ?? 0, serverMinutes ?? 0);
  const studyLabel = formatCompactStudyMinutes(todayMinutes ?? 0);

  const explore = () => router.push(APP_ROUTES.curriculum);
  const review = () => router.push(buildVocabularyDueRoute());
  const openProgress = () => router.push(APP_ROUTES.progress);

  return (
    <Screen edges={['top']}>
      <HomeTopBar
        greeting={name ? t('home.greeting', { name }) : t('tabs.home')}
        learningContext={statusLabel}
        avatar={{
          name: name || (gate?.status === 'ready' ? gate.me.email : null) || '',
          uri: profile?.avatarUrl,
          preset: profile?.avatarPreset,
          plus: isPlus,
        }}
        onOpenProfile={() => router.navigate(APP_ROUTES.profile)}
        actions={(
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={todayMinutes == null
              ? t('home.notRecorded')
              : t('home.timeSpent', { minutes: todayMinutes })}
            onPress={openProgress}
            hitSlop={6}
            className="min-h-9 flex-row items-center gap-1 rounded-full border border-border/70 bg-surface px-2.5 py-1 active:opacity-80"
          >
            <Icon icon={Clock3} size="inline" tone={todayMinutes && todayMinutes > 0 ? 'primary' : 'muted'} />
            <Text variant="caption" className="font-semibold text-foreground" numeric>{studyLabel}</Text>
          </AnimatedPressable>
        )}
      />

      {gamification.isLoading ? (
        <Skeleton className="h-24 w-full rounded-2xl" />
      ) : summary ? (
        <HomeLevel summary={summary} />
      ) : (
        <AlertBanner
          tone="warning"
          message={t('home.progressUnavailable')}
          actionLabel={t('common:actions.retry')}
          onAction={() => void gamification.refetch()}
        />
      )}

      <AdaptiveSplit
        primary={(
          <>
            {continuation.isPaused ? (
              <AlertBanner tone="warning" message={t('home.continuePaused')} />
            ) : continuation.isError ? (
              <AlertBanner
                tone="warning"
                message={t(next ? 'home.continueStale' : 'home.continueUnavailable')}
                actionLabel={t('common:actions.retry')}
                onAction={() => void continuation.refetch({ cancelRefetch: false })}
              />
            ) : null}

            {continuation.isLoading ? <Skeleton className="h-64 w-full rounded-2xl" /> : next ? (
              <LessonJacket
                next={next}
                loading={launcher.pending}
                paused={continuation.isPaused}
                failed={Boolean(launchError && !forbidden)}
                onContinue={() => void launcher.launch({ pathId: next.pathId, itemId: next.itemId, requireSuggested: true })}
                onPath={() => router.push(buildCurriculumPathRoute(next.pathId))}
              />
            ) : (
              <StarterJacket
                review={reviewFirst}
                onReview={review}
                onExplore={explore}
                title={reviewFirst
                  ? t('home.reviewCount', { value: number.format(dueTotal) })
                  : starterTopic
                    ? t('home.starterTitle', { topic: t(`onboarding.goals.${starterTopic}`) })
                    : t('curriculum.title')}
              />
            )}

            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={t('curriculum.title')}
              onPress={explore}
              className="min-h-14 flex-row items-center justify-between gap-3 rounded-2xl border border-border/70 bg-surface px-3.5 py-3 active:opacity-85"
            >
              <View className="min-w-0 flex-1 flex-row items-center gap-3">
                <View className="h-9 w-9 items-center justify-center rounded-xl bg-primary-subtle">
                  <Icon icon={Route} tone="primary" size={18} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-semibold" numberOfLines={1}>{t('curriculum.title')}</Text>
                  <Text variant="caption" numberOfLines={1}>{t('home.allPaths')}</Text>
                </View>
              </View>
              <Icon icon={ChevronRight} size="inline" tone="muted" />
            </AnimatedPressable>

            <View className={stackActions ? 'gap-2.5' : 'flex-row items-stretch gap-2.5'}>
              <View className={stackActions ? undefined : 'min-w-0 flex-[3]'}>
                <HomeMissions onPress={() => setMissionsOpen(true)} />
              </View>

              {due.isLoading ? (
                <Skeleton className="h-16 flex-[2] rounded-2xl" />
              ) : !due.isError && !due.isPaused && !reviewFirst && dueTotal > 0 ? (
                <AnimatedPressable
                  accessibilityRole="button"
                  accessibilityLabel={`${t('home.dueTitle')} · ${number.format(dueTotal)}`}
                  onPress={review}
                  className={stackActions
                    ? 'min-h-14 flex-row items-center justify-between rounded-2xl border border-border/70 bg-surface px-3.5 py-3'
                    : 'min-h-14 min-w-0 flex-[2] flex-row items-center justify-between gap-2 rounded-2xl border border-border/70 bg-surface px-3.5 py-3'}
                >
                  <View className="min-w-0 flex-1">
                    <Text variant="h3" className="font-semibold" numeric>{number.format(dueTotal)}</Text>
                    <Text variant="caption" numberOfLines={1}>{t('home.dueTitle')}</Text>
                  </View>
                  <Icon icon={Layers} size={18} tone="primary" />
                </AnimatedPressable>
              ) : null}
            </View>

            {due.isError || due.isPaused ? (
              <AlertBanner
                tone="warning"
                message={t('home.dueError')}
                actionLabel={t('common:actions.retry')}
                onAction={() => void due.refetch()}
              />
            ) : null}

            <DailyWord day={day} pack={wordPack} />
          </>
        )}
        secondary={(
          <View className="gap-4">
            <HomeWeaknessCard
              weaknesses={analytics.data?.weaknesses ?? []}
              loading={analytics.isLoading}
              failed={analytics.isError}
              onRetry={() => void analytics.refetch()}
              onOpenAll={openProgress}
            />

            <HomeWeekSummary
              hasHistory={Boolean(analytics.data?.hasHistory)}
              week={analytics.data?.week}
              loading={analytics.isLoading}
              error={analytics.isError}
              onRetry={() => void analytics.refetch()}
              onOpenProgress={openProgress}
            />
          </View>
        )}
      />

      <QuickMissionsSheet open={missionsOpen} onClose={() => setMissionsOpen(false)} />
      <UpgradePromptSheet
        open={Boolean(forbidden)}
        error={forbidden}
        onClose={launcher.reset}
        featureAccess={forbidden?.featureKey ? getFeature(forbidden.featureKey) : null}
      />
    </Screen>
  );
}
