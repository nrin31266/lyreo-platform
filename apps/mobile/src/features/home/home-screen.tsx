import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { ArrowRight, Bell, BookOpen, ChevronRight, Layers, Search, SpellCheck } from 'lucide-react-native';
import { useMemo } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { HomeTopBar } from '@/components/navigation/home-top-bar';
import { ErrorState } from '@/components/states/error-state';
import { StudyLaunchCard } from '@/components/study/study-launch-card';
import { AdaptiveSplit } from '@/components/ui/adaptive-split';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { curriculumContinue } from '@/features/curriculum/curriculum-api';
import { CurriculumCover, CurriculumProgress } from '@/features/curriculum/curriculum-screens';
import { useCurriculumLauncher } from '@/features/curriculum/use-curriculum-launcher';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { useUnreadNotifications } from '@/features/notifications/use-unread-notifications';
import { ONBOARDING_GOALS } from '@/features/onboarding/validation';
import { type GamificationSummary, ProgressSummary } from '@/features/progress/progress-summary';
import { useVocabularyDueSummary } from '@/features/vocabulary/collections-queries';
import { useVocabularyPack, useVocabularyPacks } from '@/features/vocabulary/study-queries';
import { APP_ROUTES, buildCurriculumPathRoute, buildLexiconSearchRoute, buildVocabularyDueRoute, buildVocabularyFlashcardRoute } from '@/navigation/routes';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';

type HomeWeek = {
  hasHistory: boolean;
  week: { activeDays: number; lessonCount: number; vocabularyReviewCount: number; grammarAnswerCount: number; toeicQuestionCount: number };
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
  // Keep invalidations queued while studying instead of refreshing Home for every answer.
  const gamification = useQuery({
    subscribed: focused,
    queryKey: queryKeys.gamification.summary(),
    queryFn: ({ signal }) => client.request<GamificationSummary & { studiedToday: boolean }>('/api/v1/gamification/summary', { signal }),
  });
  const analytics = useQuery({
    subscribed: focused,
    queryKey: queryKeys.analytics.overview(),
    queryFn: ({ signal }) => client.request<HomeWeek>('/api/v1/analytics/overview', { signal }),
  });
  const continuation = useQuery({ ...curriculumContinue(client), subscribed: focused });
  const next = continuation.data?.hasNext ? continuation.data : null;
  const launcher = useCurriculumLauncher();
  const due = useVocabularyDueSummary();
  const notifications = useUnreadNotifications();
  const packs = useVocabularyPacks();
  const available = (packs.data ?? []).filter(pack => !pack.locked && pack.entryCount > 0);
  const pack = available.find(candidate => candidate.completedEntries > 0 && candidate.completedEntries < candidate.entryCount) ?? available[0];
  const packDetails = useVocabularyPack(pack?.id ?? null);
  const { isPlus, getFeature } = useEntitlements();
  const summary = gamification.data;
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const { fontScale, width } = useWindowDimensions();
  const stackPathActions = fontScale >= 1.3 || width < 360;
  const goal = ONBOARDING_GOALS.find(value => value === profile?.goal && value !== 'UNDECIDED');
  const goalLabel = goal === 'TOEIC' ? goal : goal ? t(`onboarding.goals.${goal}`) : undefined;
  const level = profile?.currentLevel?.match(/^[ABC][12]$/)?.[0];
  const statusLabel = [goalLabel, level].filter(Boolean).join(' · ');
  // No next item can also mean a returning learner has finished or lost access to a path.
  const starterTopic = continuation.isSuccess && !continuation.isPaused
    && analytics.isSuccess && !analytics.isPaused && analytics.data.hasHistory === false
    && profile?.starterSuggestion?.topic === goal ? goal : undefined;
  const launchError = next && launcher.errorItemId === next.itemId ? launcher.error : null;
  const forbidden = launchError instanceof ApiError && launchError.kind === 'forbidden' ? launchError : null;
  const guessRoute = pack && (packDetails.data?.modeAvailability?.GUESS_WORD ?? 0) > 0
    ? buildVocabularyGuessRoute({ kind: 'CREATE', input: { scope: { type: 'PACK', id: pack.id }, limit: 20, autoStart: true } })
    : APP_ROUTES.tabs.vocabulary;
  const flashcardsRoute = pack ? buildVocabularyFlashcardRoute({ packId: pack.id, limit: 30, scope: 'DUE_AND_NEW', autoStart: true })
    : APP_ROUTES.tabs.vocabulary;
  const shortcuts = [
    { key: 'home.shortcutLessons', icon: BookOpen, href: APP_ROUTES.tabs.learn },
    { key: 'home.shortcutGuess', icon: SpellCheck, href: guessRoute },
    { key: 'home.shortcutFlashcards', icon: Layers, href: flashcardsRoute },
    { key: 'home.shortcutDictionary', icon: Search, href: buildLexiconSearchRoute() },
  ] as const satisfies readonly { key: string; icon: typeof BookOpen; href: Href }[];
  const week = analytics.data?.week;
  const pathHeader = (
    <View className="flex-row flex-wrap items-center justify-between gap-x-2">
      <Text variant="eyebrow">{next ? t(`curriculum.types.${next.contentType}`) : t('curriculum.title')}</Text>
      <Button size="sm" variant="ghost" className="min-h-11 px-1" labelClassName="text-primary"
        rightIcon={<Icon icon={ChevronRight} size="inline" tone="primary" />}
        onPress={() => router.push(APP_ROUTES.curriculum)}>
        {t('home.allPaths')}
      </Button>
    </View>
  );

  return (
    <Screen edges={['top']}>
      <View className="gap-2">
        <HomeTopBar
          learningContext={statusLabel}
          avatar={{
            name: name || (gate?.status === 'ready' ? gate.me.email : null) || '',
            uri: profile?.avatarUrl,
            preset: profile?.avatarPreset,
            plus: isPlus,
          }}
          onOpenProfile={() => router.navigate(APP_ROUTES.profile)}
        />
        <View className="gap-1">
          <Text accessibilityRole="header" variant="h2">
            {name ? t('home.greeting', { name }) : t('tabs.home')}
          </Text>
          {profile?.dailyMinutes ? (
            <Text variant="caption" numeric>
              {t('home.dailyGoal', { minutes: number.format(profile.dailyMinutes) })}
            </Text>
          ) : null}
        </View>
      </View>

      <AdaptiveSplit
        primary={(
          <>
            {continuation.isPaused ? (
              <AlertBanner tone="warning" message={t('home.continuePaused')} />
            ) : continuation.isError ? (
              <AlertBanner tone="warning" message={t(next ? 'home.continueStale' : 'home.continueUnavailable')}
                actionLabel={t('common:actions.retry')} onAction={() => void continuation.refetch({ cancelRefetch: false })} />
            ) : null}
            {continuation.isLoading ? (
              <Card className="gap-3 border-primary/25 pt-1">
                {pathHeader}
                <Skeleton className="h-36 w-full" />
              </Card>
            ) : next ? (
              <Card className="gap-3 border-primary/25 pt-1">
                {pathHeader}
                <View className="flex-row items-center gap-3">
                  <View className="min-w-0 flex-1 gap-1">
                    <Text variant="h3" accessibilityRole="header">{next.contentTitle || next.sectionTitle}</Text>
                    <Text variant="caption">{next.pathName}{next.contentTitle ? ` · ${next.sectionTitle}` : ''}</Text>
                  </View>
                  <CurriculumCover pathId={next.pathId} coverUrl={next.coverUrl} compact />
                </View>
                <CurriculumProgress completed={next.completedRequiredItems} total={next.totalRequiredItems} />
                {launchError && !forbidden ? (
                  <Text accessibilityLiveRegion="polite" variant="caption" className="text-destructive">
                    {t('curriculum.launchFailed')}
                  </Text>
                ) : null}
                <View className={stackPathActions ? 'gap-2' : 'flex-row items-center gap-2'}>
                  <Button className={stackPathActions ? undefined : 'flex-1'} loading={launcher.pending} disabled={continuation.isPaused}
                    rightIcon={<Icon icon={ArrowRight} size="inline" tone="primaryForeground" />}
                    onPress={() => void launcher.launch({ pathId: next.pathId, itemId: next.itemId, requireSuggested: true })}>
                    {t('home.continueTitle')}
                  </Button>
                  <Button variant="ghost" labelClassName="text-primary" className="px-2"
                    onPress={() => router.push(buildCurriculumPathRoute(next.pathId))}>
                    {t('home.viewPath')}
                  </Button>
                </View>
              </Card>
            ) : (
              <StudyLaunchCard href={APP_ROUTES.curriculum}
                title={starterTopic ? t('home.starterTitle', { topic: t(`onboarding.goals.${starterTopic}`) }) : t('curriculum.title')}
                action={t('home.explorePaths')} mascot="listening" />
            )}
            {gamification.isPending ? <Skeleton className="h-12 w-full" /> : summary ? (
              <View className="gap-1">
                <ProgressSummary summary={summary} onPress={() => router.push(APP_ROUTES.progress)} />
                {summary.studiedToday ? <Text variant="caption">{t('home.studiedToday')}</Text> : null}
              </View>
            ) : <ErrorState onRetry={() => void gamification.refetch()} />}
            <View className="gap-2">
              <SectionHeader title={t('home.quickLinks')} />
              <View className="flex-row flex-wrap gap-2">
                {shortcuts.map(({ key, icon, href }) => (
                  <Button key={key} variant="outline"
                    className={fontScale >= 1.3 ? 'w-full justify-start' : 'grow basis-[45%] justify-start px-3'}
                    labelClassName="text-left"
                    loading={key === 'home.shortcutGuess' ? packs.isPending || (Boolean(pack) && packDetails.isPending)
                      : key === 'home.shortcutFlashcards' && packs.isPending}
                    onPress={() => href === APP_ROUTES.tabs.learn ? router.navigate(href) : router.push(href)}
                    leftIcon={<Icon icon={icon} size="inline" tone="primary" />}>{t(key)}</Button>
                ))}
              </View>
            </View>
          </>
        )}
        secondary={(
          <View className="gap-3">
            <SectionHeader title={t('home.weekTitle')} />
            {analytics.isPending ? <Skeleton className="h-24 w-full" /> : analytics.isError ? (
              <ErrorState onRetry={() => void analytics.refetch()} />
            ) : analytics.data.hasHistory && week ? (
              <Card className="gap-2">
                <Text variant="subtitle">{t('progress.activeDays', { count: week.activeDays })}</Text>
                {([
                  ['home.weekLessons', week.lessonCount], ['home.weekWords', week.vocabularyReviewCount],
                  ['home.weekGrammar', week.grammarAnswerCount], ['home.weekToeic', week.toeicQuestionCount],
                ] as const).map(([key, value]) => (
                  <View key={key} className="flex-row items-center justify-between gap-2">
                    <Text variant="caption" className="shrink">{t(key)}</Text>
                    <Text variant="subtitle" numeric>{number.format(value)}</Text>
                  </View>
                ))}
              </Card>
            ) : <Text variant="caption">{t('home.weekEmpty')}</Text>}
            {due.isPending ? <Skeleton className="h-12 w-full" /> : due.isError
              ? <ErrorState onRetry={() => void due.refetch()} />
              : <Button variant="outline" onPress={() => router.push(buildVocabularyDueRoute())}>
                {`${t('home.dueTitle')} · ${number.format(due.data.total)}`}
              </Button>}
            {notifications.isPending ? <Skeleton className="h-12 w-full" /> : notifications.isError
              ? <ErrorState onRetry={() => void notifications.refetch()} />
              : <Button variant="outline" onPress={() => router.navigate(APP_ROUTES.tabs.notifications)}
                leftIcon={<Icon icon={Bell} size="inline" tone="primary" />}>
                {`${t('home.notifications')} · ${t(notifications.data.unreadCount ? 'home.unread' : 'home.noUnread',
                  { count: notifications.data.unreadCount })}`}
              </Button>}
          </View>
        )}
      />
      <UpgradePromptSheet open={Boolean(forbidden)} error={forbidden} onClose={launcher.reset}
        featureAccess={forbidden?.featureKey ? getFeature(forbidden.featureKey) : null} />
    </Screen>
  );
}
