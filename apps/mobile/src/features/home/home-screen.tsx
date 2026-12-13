import { useQuery } from '@tanstack/react-query';
import { useIsFocused, useRouter, type Href } from 'expo-router';
import { BookMarked, BookOpen, ChevronRight, Layers, Search, SpellCheck } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { HomeTopBar } from '@/components/navigation/home-top-bar';
import { AdaptiveSplit } from '@/components/ui/adaptive-split';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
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
import { useVocabularyDueSummary } from '@/features/vocabulary/collections-queries';
import { useVocabularyPack, useVocabularyPacks } from '@/features/vocabulary/study-queries';
import { APP_ROUTES, buildCurriculumPathRoute, buildLexiconSearchRoute, buildVocabularyDueRoute, buildVocabularyFlashcardRoute } from '@/navigation/routes';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { DailyWord, HomeInbox, HomeMissions, useHomeDay } from './home-highlights';
import { LessonJacket, PracticeAction, StarterJacket } from './home-studio';
import { HomeLevel, TodayMinutes, WeekDisclosure } from './home-today';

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
    queryFn: ({ signal }) => getRewardSummary(client, signal),
  });
  const continuation = useQuery({ ...curriculumContinue(client), subscribed: focused });
  const next = continuation.data?.hasNext ? continuation.data : null;
  const launcher = useCurriculumLauncher();
  const due = useVocabularyDueSummary();
  const day = useHomeDay();
  const packs = useVocabularyPacks('preview');
  const { isPlus, getFeature, isError: entitlementError, isLoading: entitlementPending } = useEntitlements({ subscribed: focused });
  const available = (packs.data ?? []).filter(pack => !pack.locked && pack.entryCount > 0 &&
    (pack.accessMode === 'PUBLIC' || (pack.accessMode === 'FEATURE' && pack.requiredFeatureKey
      && !entitlementPending && !entitlementError && getFeature(pack.requiredFeatureKey)?.granted)));
  const pack = available.find(candidate => candidate.completedEntries > 0 && candidate.completedEntries < candidate.entryCount) ?? available[0];
  const packDetails = useVocabularyPack(pack?.id ?? null, pack?.accessMode === 'PUBLIC' ? 'preview' : 'study');
  // The list, detail and unit may have been cached at different times. Never
  // fall back to a formerly public preview after the pack's policy changed.
  const wordPack = !packs.isError && !packs.isPaused && !packDetails.isError && !packDetails.isPaused &&
    pack && packDetails.data?.pack?.id === pack.id && !packDetails.data.pack.locked &&
    packDetails.data.pack.accessMode === pack.accessMode && packDetails.data.pack.requiredFeatureKey === pack.requiredFeatureKey &&
    !(pack.accessMode === 'FEATURE' && (packs.isFetching || packDetails.isFetching)) ? packDetails.data : undefined;
  const dueTotal = due.data?.total ?? 0;
  const reviewFirst = continuation.isSuccess && !continuation.isPaused && !next &&
    due.isSuccess && !due.isPaused && dueTotal > 0;
  const openNotebook = () => router.navigate({ pathname: APP_ROUTES.tabs.vocabulary, params: { view: 'notebook' } });
  const summary = gamification.data;
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const { fontScale, width } = useWindowDimensions();
  const stackActions = fontScale >= 1.3 || width < 360;
  const goal = ONBOARDING_GOALS.find(value => value === profile?.goal && value !== 'UNDECIDED');
  const goalLabel = goal === 'TOEIC' ? goal : goal ? t(`onboarding.goals.${goal}`) : undefined;
  const level = profile?.currentLevel?.match(/^[ABC][12]$/)?.[0];
  const statusLabel = [goalLabel, level].filter(Boolean).join(' · ');
  // Overview also includes every weakness. Do not download it for a collapsed week
  // unless we really need to distinguish a first visit from a finished path.
  const [weekOpen, setWeekOpen] = useState(false);
  const needsStarter = Boolean(goal && profile?.starterSuggestion?.topic === goal
    && continuation.isSuccess && !continuation.isPaused && !next && !due.isLoading && !reviewFirst);
  const analytics = useQuery({
    subscribed: focused,
    enabled: weekOpen || needsStarter,
    queryKey: queryKeys.analytics.overview(),
    queryFn: ({ signal }) => client.request<HomeWeek>('/api/v1/analytics/overview', { signal }),
  });
  const starterTopic = needsStarter && analytics.isSuccess && !analytics.isPaused && analytics.data.hasHistory === false
    ? goal : undefined;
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
  const explore = () => router.push(APP_ROUTES.curriculum);
  const review = () => router.push(buildVocabularyDueRoute());

  return (
    <Screen edges={['top']}>
      <HomeTopBar
        inbox={<HomeInbox />}
        greeting={name ? t('home.greeting', { name }) : t('tabs.home')}
        learningContext={statusLabel}
        avatar={{
          name: name || (gate?.status === 'ready' ? gate.me.email : null) || '',
          uri: profile?.avatarUrl,
          preset: profile?.avatarPreset,
          plus: isPlus,
        }}
        onOpenProfile={() => router.navigate(APP_ROUTES.profile)}
      />
      <AdaptiveSplit
        primary={(
          <>
            {continuation.isPaused ? (
              <AlertBanner tone="warning" message={t('home.continuePaused')} />
            ) : continuation.isError ? (
              <AlertBanner tone="warning" message={t(next ? 'home.continueStale' : 'home.continueUnavailable')}
                actionLabel={t('common:actions.retry')} onAction={() => void continuation.refetch({ cancelRefetch: false })} />
            ) : null}
            {continuation.isLoading ? <Skeleton className="h-64 w-full" /> : next ? (
              <LessonJacket next={next} loading={launcher.pending} paused={continuation.isPaused}
                failed={Boolean(launchError && !forbidden)}
                onContinue={() => void launcher.launch({ pathId: next.pathId, itemId: next.itemId, requireSuggested: true })}
                onPath={() => router.push(buildCurriculumPathRoute(next.pathId))} />
            ) : (
              <StarterJacket review={reviewFirst} onReview={review} onExplore={explore}
                title={reviewFirst ? t('home.reviewCount', { value: number.format(dueTotal) })
                  : starterTopic ? t('home.starterTitle', { topic: t(`onboarding.goals.${starterTopic}`) }) : t('curriculum.title')} />
            )}
            <View className={stackActions ? 'gap-2' : 'flex-row items-center gap-3'}>
              <View className={stackActions ? undefined : 'min-w-0 flex-[3]'}><HomeMissions /></View>
              {due.isLoading ? <Skeleton className="h-12 flex-1" /> : !due.isError && !due.isPaused && !reviewFirst && dueTotal > 0 ? (
                <AnimatedPressable accessibilityRole="button" accessibilityLabel={`${t('home.dueTitle')} · ${number.format(dueTotal)}`}
                  onPress={review} className={stackActions
                    ? 'min-h-12 flex-row items-center gap-2 border-t border-border'
                    : 'min-h-12 min-w-0 flex-[2] justify-center border-l border-border pl-4'}>
                  <Text variant="h2" className="font-semibold" numeric>{number.format(dueTotal)}</Text>
                  <Text variant="caption">{t('home.dueTitle')}</Text>
                </AnimatedPressable>
              ) : null}
            </View>
            {due.isError || due.isPaused ? (
              <AlertBanner tone="warning" message={t('home.dueError')} actionLabel={t('common:actions.retry')} onAction={() => void due.refetch()} />
            ) : null}
            {/* Keep the default trailing study-tool handle clear of both links. */}
            <View className="flex-row flex-wrap items-center gap-x-6 border-t border-border pr-14">
              <Button variant="ghost" className="justify-start px-0" labelClassName="text-muted-foreground"
                leftIcon={<Icon icon={BookMarked} tone="muted" size="inline" />} onPress={openNotebook}>
                {t('vocabularyHub.notebookTab')}
              </Button>
              {next || continuation.isLoading ? <Button variant="ghost" className="px-0" labelClassName="text-muted-foreground"
                rightIcon={<Icon icon={ChevronRight} size="inline" tone="muted" />} onPress={explore}>{t('home.allPaths')}</Button> : null}
            </View>
          </>
        )}
        secondary={(
          <View className="gap-4">
            <TodayMinutes goal={profile?.dailyMinutes} />
            {gamification.isLoading ? <Skeleton className="h-20 w-full" /> : summary ? (
              <HomeLevel summary={summary} />
            ) : <AlertBanner tone="warning" message={t('home.progressUnavailable')}
              actionLabel={t('common:actions.retry')} onAction={() => void gamification.refetch()} />}
            <DailyWord day={day} pack={wordPack} />
            <View className="gap-3 border-b border-border pb-4">
              <Text variant="eyebrow" accessibilityRole="header" className="uppercase tracking-wider text-muted-foreground">{t('home.quickLinks')}</Text>
              <View className={fontScale >= 1.3 ? 'gap-1' : 'flex-row items-start gap-1'}>
                {shortcuts.map(({ key, icon, href }) => (
                  <PracticeAction key={key} icon={<Icon icon={icon} size={24} strokeWidth={1.75} />}
                    busy={key === 'home.shortcutGuess' ? packs.isLoading || (Boolean(pack) && packDetails.isLoading)
                      : key === 'home.shortcutFlashcards' && packs.isLoading}
                    onPress={() => href === APP_ROUTES.tabs.learn ? router.navigate(href) : router.push(href)}>
                    {t(key)}
                  </PracticeAction>
                ))}
              </View>
            </View>
            <WeekDisclosure expanded={weekOpen} onToggle={() => setWeekOpen(value => !value)}>
              {!analytics.isError && analytics.data?.hasHistory && week
                ? <Text variant="caption">{t('progress.activeDays', { count: week.activeDays })}</Text> : null}
              {analytics.isLoading ? <Skeleton className="h-24 w-full" /> : analytics.isError || !analytics.data ? (
                <AlertBanner tone="warning" message={t('home.weekUnavailable')} actionLabel={t('common:actions.retry')} onAction={() => void analytics.refetch()} />
              ) : analytics.data.hasHistory && week ? (
                <View className="flex-row flex-wrap gap-x-8 gap-y-2">
                  {([
                    ['home.weekLessons', week.lessonCount], ['home.weekWords', week.vocabularyReviewCount],
                    ['home.weekGrammar', week.grammarAnswerCount], ['home.weekToeic', week.toeicQuestionCount],
                  ] as const).map(([key, value]) => (
                    <View key={key} className={fontScale >= 1.3 ? 'w-full flex-row items-center justify-between gap-2'
                      : 'grow basis-[42%] flex-row items-center justify-between gap-2'}>
                      <Text variant="caption" className="shrink">{t(key)}</Text>
                      <Text className="font-semibold" numeric>{number.format(value)}</Text>
                    </View>
                  ))}
                </View>
              ) : <Text variant="caption">{t('home.weekEmpty')}</Text>}
              <Button variant="ghost" className="justify-start px-0" labelClassName="text-primary"
                rightIcon={<Icon icon={ChevronRight} size="inline" tone="primary" />}
                onPress={() => router.push(APP_ROUTES.progress)}>{t('tabs.learnProgressCta')}</Button>
            </WeekDisclosure>
          </View>
        )}
      />
      <UpgradePromptSheet open={Boolean(forbidden)} error={forbidden} onClose={launcher.reset}
        featureAccess={forbidden?.featureKey ? getFeature(forbidden.featureKey) : null} />
    </Screen>
  );
}
