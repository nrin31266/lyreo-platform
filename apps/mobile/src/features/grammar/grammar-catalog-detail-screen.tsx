import { useFocusEffect, useRouter } from 'expo-router';
import { Check, ChevronRight, Play, SlidersHorizontal, Trash2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { discardAssessmentSession } from '@/features/assessment/assessment-api';
import { clearAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import {
  AssessmentSessionCard,
  resolveSessionRemainingWindow,
} from '@/features/assessment/components/assessment-session-card';
import {
  DifficultyLevelBadge,
  DifficultyStrengthBars,
} from '@/features/assessment/components/difficulty-level-badge';
import { useAssessmentSessions } from '@/features/assessment/assessment-queries';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import {
  buildGrammarCatalogRoute,
  buildGrammarQuizRoute,
  leaveGrammar,
  type GrammarCatalogRoute,
  type GrammarQuizMode,
} from '@/navigation/grammar-route';
import { spacing } from '@/theme';
import { GrammarListSkeleton } from './components/grammar-list-skeleton';
import {
  GrammarBankTile,
  GrammarSubtopicTile,
  GrammarTopicIcon,
} from './components/grammar-topic-icon';
import {
  defaultGrammarQuestionCount,
  difficultyLevelTitle,
  grammarDescription,
  grammarErrorKey,
  grammarQuestionCountPresets,
  grammarTitle,
  isGrammarCatalogLocked,
} from './grammar-presentation';
import {
  useGrammarCatalogDetail,
  useGrammarCatalogInfinite,
  useGrammarDifficultyLevel,
} from './grammar-queries';
import type { GrammarCatalogItem } from './grammar-types';

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function GrammarCatalogDetailScreen({ route }: { route: GrammarCatalogRoute }) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const entitlements = useEntitlements();

  const isDifficulty = route.kind === 'difficulty';
  const navigateBack = () => leaveGrammar(router, route.kind === 'difficulty' ? undefined : route.curriculumContext);
  const catalogDetailQuery = useGrammarCatalogDetail(
    isDifficulty ? undefined : route.kind,
    isDifficulty ? undefined : route.catalogId,
    !isDifficulty,
  );
  const difficultyDetailQuery = useGrammarDifficultyLevel(
    isDifficulty ? route.level : undefined,
    isDifficulty,
  );
  const subtopicsQuery = useGrammarCatalogInfinite(
    {
      kind: 'subtopic',
      parentId: route.kind === 'topic' ? route.catalogId : undefined,
      size: 50,
    },
    { enabled: route.kind === 'topic' },
  );

  const resolvedCatalogId = isDifficulty
    ? difficultyDetailQuery.data?.catalogId
    : route.catalogId;

  const openSessionQuery = useAssessmentSessions(
    { domain: 'grammar', status: 'OPEN', catalogId: resolvedCatalogId, size: 5 },
    { enabled: Boolean(resolvedCatalogId) },
  );
  const recentSubmittedQuery = useAssessmentSessions(
    { domain: 'grammar', status: 'SUBMITTED', catalogId: resolvedCatalogId, size: 3 },
    { enabled: Boolean(resolvedCatalogId) },
  );
  const { refetch: refetchOpenSession } = openSessionQuery;
  const { refetch: refetchRecentSubmitted } = recentSubmittedQuery;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      if (resolvedCatalogId) {
        void refetchOpenSession();
        void refetchRecentSubmitted();
      }
    }, [refetchOpenSession, refetchRecentSubmitted, resolvedCatalogId]),
  );

  const initialSubtopicIds = useMemo(
    () =>
      route.kind === 'topic' && route.curriculumContext?.config?.subtopicIds?.length
        ? route.curriculumContext.config.subtopicIds
        : [],
    [route],
  );
  const [selectedSubtopicIds, setSelectedSubtopicIds] = useState<string[]>(initialSubtopicIds);
  const [isMixing, setIsMixing] = useState<boolean>(initialSubtopicIds.length > 0);
  const [studyMode, setStudyMode] = useState<GrammarQuizMode>('STUDY');
  const [selectedLimit, setSelectedLimit] = useState<number>(10);
  const [lockedSubtopic, setLockedSubtopic] = useState<GrammarCatalogItem | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [startGuardOpen, setStartGuardOpen] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<unknown>(null);

  const subtopics = useMemo(
    () => subtopicsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [subtopicsQuery.data],
  );

  const selectableSubtopicIds = useMemo(
    () =>
      subtopics
        .filter((sub) => !isGrammarCatalogLocked(sub, entitlements) && sub.questionCount > 0)
        .map((sub) => sub.id),
    [entitlements, subtopics],
  );

  const selectedSubtopicCount = useMemo(() => {
    if (route.kind !== 'topic' || selectedSubtopicIds.length === 0) return null;
    const byId = new Map(subtopics.map((sub) => [sub.id, sub.questionCount]));
    return selectedSubtopicIds.reduce((sum, id) => sum + (byId.get(id) ?? 0), 0);
  }, [route.kind, selectedSubtopicIds, subtopics]);

  const availableQuestions = useMemo(() => {
    if (isDifficulty) {
      return difficultyDetailQuery.data?.questionCount ?? 0;
    }
    if (selectedSubtopicCount !== null) {
      return selectedSubtopicCount;
    }
    return catalogDetailQuery.data?.questionCount ?? 0;
  }, [
    catalogDetailQuery.data?.questionCount,
    difficultyDetailQuery.data?.questionCount,
    isDifficulty,
    selectedSubtopicCount,
  ]);

  const countPresets = useMemo(
    () => grammarQuestionCountPresets(availableQuestions),
    [availableQuestions],
  );

  useEffect(() => {
    const preferred =
      route.kind !== 'difficulty' ? route.curriculumContext?.config?.questionCount : undefined;
    const nextDefault = defaultGrammarQuestionCount(availableQuestions, preferred);
    setSelectedLimit((prev) => {
      if (availableQuestions <= 0) return 0;
      if (prev >= 1 && prev <= Math.min(50, availableQuestions) && countPresets.includes(prev)) {
        return prev;
      }
      return nextDefault;
    });
  }, [availableQuestions, countPresets, route]);

  const studyModeOptions = useMemo(
    () => [
      { value: 'STUDY' as const, label: t('grammar.studyModes.STUDY') },
      { value: 'PRACTICE' as const, label: t('grammar.studyModes.PRACTICE') },
    ],
    [t],
  );

  const toggleSubtopicSelection = useCallback(
    (sub: GrammarCatalogItem) => {
      if (isGrammarCatalogLocked(sub, entitlements)) {
        setLockedSubtopic(sub);
        return;
      }
      if (sub.questionCount <= 0) return;
      setSelectedSubtopicIds((prev) =>
        prev.includes(sub.id) ? prev.filter((id) => id !== sub.id) : [...prev, sub.id],
      );
    },
    [entitlements],
  );

  const openSubtopicDetail = useCallback(
    (sub: GrammarCatalogItem) => {
      if (isGrammarCatalogLocked(sub, entitlements)) {
        setLockedSubtopic(sub);
        return;
      }
      const parentTitle = catalogDetailQuery.data
        ? grammarTitle(catalogDetailQuery.data, i18n.language)
        : undefined;
      router.push(
        buildGrammarCatalogRoute({
          kind: 'subtopic',
          catalogId: sub.id,
          parentTitle,
        }),
      );
    },
    [catalogDetailQuery.data, entitlements, i18n.language, router],
  );

  const toggleMixingMode = useCallback(() => {
    setIsMixing((prev) => {
      if (prev) {
        setSelectedSubtopicIds([]);
      }
      return !prev;
    });
  }, []);

  const isLoading = isDifficulty
    ? difficultyDetailQuery.isLoading
    : catalogDetailQuery.isLoading;
  const isError = isDifficulty ? difficultyDetailQuery.isError : catalogDetailQuery.isError;
  const error = isDifficulty ? difficultyDetailQuery.error : catalogDetailQuery.error;

  if (isLoading) {
    return (
      <Screen edges={['top']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={navigateBack} />
        <GrammarListSkeleton rows={4} />
      </Screen>
    );
  }

  if (isError || (!isDifficulty && !catalogDetailQuery.data) || (isDifficulty && !difficultyDetailQuery.data)) {
    return (
      <Screen edges={['top']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={navigateBack} />
        <ErrorState
          message={t(grammarErrorKey(error))}
          onRetry={() => {
            if (isDifficulty) {
              void difficultyDetailQuery.refetch();
            } else {
              void catalogDetailQuery.refetch();
            }
          }}
        />
      </Screen>
    );
  }

  const difficultyData = difficultyDetailQuery.data;
  const catalogData = catalogDetailQuery.data;

  const title = isDifficulty
    ? `${t('grammar.part5DifficultyPrefix')} · ${difficultyLevelTitle(difficultyData!, i18n.language)}`
    : grammarTitle(catalogData!, i18n.language);
  const fallbackDifficultyDesc =
    isDifficulty && difficultyData && difficultyData.level >= 1 && difficultyData.level <= 5
      ? t(`grammar.difficultyDescriptions.${difficultyData.level}` as `grammar.difficultyDescriptions.${1 | 2 | 3 | 4 | 5}`)
      : null;
  const description = isDifficulty
    ? (i18n.language.startsWith('vi') && difficultyData!.descriptionVi?.trim()) || fallbackDifficultyDesc || t('grammar.part5Description')
    : grammarDescription(catalogData!, i18n.language);
  const catalogLocked = !isDifficulty && isGrammarCatalogLocked(catalogData!, entitlements);
  const openSession =
    (openSessionQuery.data?.items ?? []).find(
      (item) => !resolveSessionRemainingWindow(item).expired,
    ) ?? null;
  const recentSessions = recentSubmittedQuery.data?.items ?? [];

  const openWindow = openSession ? resolveSessionRemainingWindow(openSession) : null;
  const openRemainingLabel =
    openWindow && !openWindow.expired
      ? openWindow.hours > 0
        ? t('grammar.remainingTimeHoursMinutes', { hours: openWindow.hours, minutes: openWindow.minutes })
        : t('grammar.remainingTimeMinutes', { minutes: Math.max(1, openWindow.minutes) })
      : null;

  const pushCreateQuiz = () => {
    if (isDifficulty && difficultyData) {
      router.push(
        buildGrammarQuizRoute({
          kind: 'CREATE_DIFFICULTY',
          level: difficultyData.level,
          limit: selectedLimit,
          mode: studyMode,
          title,
        }),
      );
      return;
    }

    if (route.kind !== 'difficulty') {
      router.push(
        buildGrammarQuizRoute({
          kind: 'CREATE',
          catalogKind: route.kind,
          catalogId: route.catalogId,
          limit: selectedLimit,
          mode: studyMode,
          ...(route.kind === 'topic' && selectedSubtopicIds.length > 0
            ? { subtopicIds: selectedSubtopicIds }
            : {}),
          title,
          ...(route.curriculumContext ? { curriculumContext: route.curriculumContext } : {}),
        }),
      );
    }
  };

  const discardOpenSession = async () => {
    if (!openSession || discarding) return false;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await discardAssessmentSession(client, openSession.id);
      await clearAssessmentDraft(resolveBaseUrl(), learnerId, openSession.id).catch(() => undefined);
      await queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('grammar') });
      return true;
    } catch (failure) {
      setDiscardError(failure);
      return false;
    } finally {
      setDiscarding(false);
    }
  };

  const handleStart = () => {
    if (catalogLocked && catalogData) {
      setLockedSubtopic(catalogData);
      return;
    }
    if (selectedLimit <= 0) return;
    if (openSession) {
      setStartGuardOpen(true);
      return;
    }
    pushCreateQuiz();
  };

  const listHeader = (
    <View className="gap-4 pb-2">
      <StudySessionHeader
        backLabel={t('settings.back')}
        title={route.kind !== 'difficulty' ? route.parentTitle : undefined}
        onBack={navigateBack}
      />

      <View className="flex-row items-start gap-3">
        {route.kind === 'topic' ? (
          <GrammarTopicIcon
            iconName={catalogData?.icon}
            accent={(catalogData?.orderIndex ?? 0) > 10}
            locked={catalogLocked}
          />
        ) : route.kind === 'bank' ? (
          <GrammarBankTile year={catalogData?.year} locked={catalogLocked} />
        ) : route.kind === 'subtopic' ? (
          <GrammarSubtopicTile
            index={Math.max(0, (catalogData?.orderIndex ?? 1) - 1)}
            difficultyLevel={catalogData?.difficultyLevel}
            locked={catalogLocked}
          />
        ) : isDifficulty && difficultyData ? (
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted/70">
            <DifficultyStrengthBars level={difficultyData.level} />
          </View>
        ) : null}

        <View className="min-w-0 flex-1 gap-1.5">
          <Text variant="h1" accessibilityRole="header">
            {title}
          </Text>
          {description ? (
            <Text className="leading-6 text-muted-foreground">{description}</Text>
          ) : null}
          <View className="flex-row flex-wrap items-center gap-2 pt-0.5">
            {!isDifficulty && catalogData?.accessMode === 'FEATURE' ? (
              <PlanBadge plan="PLUS" locked={catalogLocked} />
            ) : null}
            {isDifficulty ? <DifficultyLevelBadge level={difficultyData!.level} showBars={false} /> : null}
            {!isDifficulty && catalogData?.difficultyLevel ? (
              <DifficultyLevelBadge level={catalogData.difficultyLevel} />
            ) : null}
            {!isDifficulty && catalogData?.year ? (
              <Badge tone="primary" label={String(catalogData.year)} />
            ) : null}
            <Text variant="caption" numeric className="font-medium text-muted-foreground">
              {t('grammar.questionCount', { count: availableQuestions })}
            </Text>
          </View>
        </View>
      </View>

      {discardError ? (
        <AlertBanner tone="error" message={t(grammarErrorKey(discardError))} />
      ) : null}

      {openSession ? (
        <View className="flex-row items-center gap-3 rounded-lg border border-primary/20 bg-primary-subtle px-3.5 py-2.5">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('grammar.resumeBannerTitle')}
            onPress={() =>
              router.push(
                buildGrammarQuizRoute({
                  kind: 'RESUME',
                  sessionId: openSession.id,
                  ...(route.kind !== 'difficulty' && route.curriculumContext
                    ? { curriculumContext: route.curriculumContext }
                    : {}),
                }),
              )
            }
            className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80"
          >
            <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-elevated">
              <Icon icon={Play} size="control" tone="primary" accessible={false} importantForAccessibility="no" />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="body" className="font-bold text-primary-subtle-foreground" numberOfLines={1}>
                {t('grammar.resumeBannerTitle')}
              </Text>
              <Text variant="caption" className="text-primary-subtle-foreground/80" numberOfLines={1}>
                {openRemainingLabel ? `${openRemainingLabel} · ` : ''}
                {t('grammar.resumeBannerAction')}
              </Text>
            </View>
          </Pressable>
          <View className="flex-row items-center gap-1">
            <IconButton
              size="sm"
              variant="ghost"
              disabled={discarding}
              accessibilityLabel={t('assessment.discardSession')}
              icon={<Icon icon={Trash2} size="inline" tone="muted" />}
              onPress={() => setConfirmDiscard(true)}
            />
            <Button
              size="sm"
              disabled={discarding}
              leftIcon={<Icon icon={Play} size="inline" tone="primaryForeground" />}
              onPress={() =>
                router.push(
                  buildGrammarQuizRoute({
                    kind: 'RESUME',
                    sessionId: openSession.id,
                    ...(route.kind !== 'difficulty' && route.curriculumContext
                      ? { curriculumContext: route.curriculumContext }
                      : {}),
                  }),
                )
              }
            >
              {t('vocabularyPractice.resumeBannerCta')}
            </Button>
          </View>
        </View>
      ) : null}

      {countPresets.length > 0 ? (
        <View className="gap-3 rounded-lg border border-border/70 bg-surface p-3.5">
          <View className="gap-1.5">
            <Text variant="subtitle">{t('grammar.selectStudyMode')}</Text>
            <SegmentedControl
              value={studyMode}
              onValueChange={setStudyMode}
              options={studyModeOptions}
            />
            <Text variant="caption" className="text-muted-foreground">
              {t(`grammar.studyModeDescriptions.${studyMode}` as const)}
            </Text>
          </View>

          <View className="gap-2 pt-1">
            <Text variant="subtitle">{t('grammar.selectQuestionCount')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {countPresets.map((count) => (
                <Chip
                  key={count}
                  label={t('grammar.questionCount', { count })}
                  selected={selectedLimit === count}
                  onPress={() => setSelectedLimit(count)}
                />
              ))}
            </View>
          </View>
        </View>
      ) : (
        <EmptyState
          title={t('grammar.noQuestionsTitle')}
          message={t('grammar.noQuestionsMessage')}
          icon={<Mascot mood="empty-chest" size="sm" />}
        />
      )}

      {route.kind === 'topic' ? (
        <View className="gap-1.5 pt-1">
          <View className="flex-row items-center justify-between gap-2">
            <SectionHeader title={t('grammar.subtopicsHeading')} />
            {selectableSubtopicIds.length > 1 ? (
              <Button
                size="sm"
                variant={isMixing ? 'secondary' : 'ghost'}
                leftIcon={
                  <Icon
                    icon={isMixing ? X : SlidersHorizontal}
                    size="inline"
                    tone={isMixing ? 'foreground' : 'primary'}
                  />
                }
                onPress={toggleMixingMode}
              >
                {isMixing ? t('grammar.doneMixing') : t('grammar.mixSubtopics')}
              </Button>
            ) : null}
          </View>

          {isMixing ? (
            <View className="flex-row items-center justify-between gap-2 rounded-xl bg-primary-subtle px-3 py-2">
              <Text variant="caption" className="min-w-0 flex-1 font-medium text-primary-subtle-foreground">
                {selectedSubtopicIds.length > 0
                  ? t('grammar.selectedSubtopicsSummary', { count: selectedSubtopicIds.length })
                  : t('grammar.mixHint')}
              </Text>
              {selectedSubtopicIds.length > 0 ? (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => setSelectedSubtopicIds([])}
                >
                  {t('grammar.clearSelection')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  onPress={() => setSelectedSubtopicIds(selectableSubtopicIds)}
                >
                  {t('grammar.selectAllSubtopics')}
                </Button>
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const listFooter = (
    <View className="gap-3 pt-4">
      {route.kind === 'topic' && subtopicsQuery.isLoading ? (
        <GrammarListSkeleton rows={3} />
      ) : null}
      {recentSessions.length > 0 ? (
        <View className="gap-1">
          <SectionHeader title={t('grammar.recentAttempts')} />
          {recentSessions.map((session) => (
            <AssessmentSessionCard
              key={session.id}
              session={session}
              onPress={(chosen) =>
                router.push(buildGrammarQuizRoute({ kind: 'RESUME', sessionId: chosen.id }))
              }
            />
          ))}
        </View>
      ) : null}
    </View>
  );

  const lockedFeature = lockedSubtopic?.requiredFeatureKey
    ? entitlements.getFeature(lockedSubtopic.requiredFeatureKey)
    : undefined;

  return (
    <Screen scroll={false} edges={['top']} contentWidth="reading">
      <FlatList
        data={route.kind === 'topic' ? subtopics : []}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        renderItem={({ item, index }) => {
          const subLocked = isGrammarCatalogLocked(item, entitlements);
          const selected = selectedSubtopicIds.includes(item.id);
          const subTitle = grammarTitle(item, i18n.language);
          const isPlus = item.accessMode === 'FEATURE';
          const canSelect = isMixing && !subLocked && item.questionCount > 0;
          const isFirst = index === 0;
          const isLast = index === subtopics.length - 1;

          return (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={subTitle}
              onPress={() =>
                isMixing
                  ? subLocked
                    ? setLockedSubtopic(item)
                    : toggleSubtopicSelection(item)
                  : openSubtopicDetail(item)
              }
              className={cn(
                'min-h-[60px] flex-row items-center gap-3 border-x px-3.5 py-2.5',
                isFirst && 'rounded-t-lg border-t',
                isLast && 'mb-2 rounded-b-lg border-b',
                !isLast && 'border-b border-border/40',
                selected
                  ? 'border-primary/40 bg-primary-subtle'
                  : 'border-border/70 bg-surface',
                subLocked && 'opacity-85',
              )}
            >
              <GrammarSubtopicTile
                index={index}
                difficultyLevel={item.difficultyLevel}
                locked={subLocked}
              />

              <View className="min-w-0 flex-1 gap-1.5">
                <Text variant="body" className="font-semibold text-foreground">
                  {subTitle}
                </Text>
                <View className="flex-row flex-wrap items-center gap-2">
                  {isPlus ? <PlanBadge plan="PLUS" locked={subLocked} /> : null}
                  {item.questionCount > 0 ? (
                    <Text variant="caption" numeric className="text-muted-foreground">
                      {t('grammar.questionCount', { count: item.questionCount })}
                    </Text>
                  ) : !subLocked ? (
                    <Text variant="caption" className="text-muted-foreground">
                      {t('grammar.comingSoonCount')}
                    </Text>
                  ) : null}
                  {item.difficultyLevel ? (
                    <DifficultyLevelBadge level={item.difficultyLevel} />
                  ) : null}
                </View>
              </View>

              {canSelect ? (
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={t('grammar.a11y.toggleSubtopic', { title: subTitle })}
                  accessibilityState={{ checked: selected }}
                  onPress={() => toggleSubtopicSelection(item)}
                  hitSlop={8}
                  className={cn(
                    'h-6 w-6 items-center justify-center rounded-full border-2',
                    selected ? 'border-primary bg-primary' : 'border-border bg-background',
                  )}
                >
                  {selected ? (
                    <Icon
                      icon={Check}
                      size="inline"
                      tone="primaryForeground"
                      accessible={false}
                      importantForAccessibility="no"
                    />
                  ) : null}
                </Pressable>
              ) : (
                <Icon
                  icon={ChevronRight}
                  size="inline"
                  tone="muted"
                  accessible={false}
                  importantForAccessibility="no"
                />
              )}
            </AnimatedPressable>
          );
        }}
      />

      <ActionFooter>
        <Button
          disabled={!catalogLocked && selectedLimit <= 0}
          onPress={handleStart}
        >
          {catalogLocked
            ? t('grammar.unlockWithPlus')
            : route.kind === 'topic' && selectedSubtopicIds.length > 0
              ? t('grammar.startFilteredQuiz', {
                  count: selectedLimit,
                  subtopics: selectedSubtopicIds.length,
                })
              : t('grammar.startQuiz', { count: selectedLimit })}
        </Button>
      </ActionFooter>

      <UpgradePromptSheet
        open={lockedSubtopic !== null}
        onClose={() => setLockedSubtopic(null)}
        featureAccess={lockedFeature}
        featureLabel={lockedSubtopic ? grammarTitle(lockedSubtopic, i18n.language) : undefined}
      />

      <Dialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title={t('assessment.discardConfirmTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button variant="outline" className="flex-1" disabled={discarding} onPress={() => setConfirmDiscard(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              loading={discarding}
              onPress={() => void discardOpenSession().then((ok) => {
                if (ok) setConfirmDiscard(false);
              })}
            >
              {t('assessment.discardConfirmCta')}
            </Button>
          </View>
        }
      >
        <Text className="leading-6 text-muted-foreground">
          {t('assessment.discardConfirmBody')}
        </Text>
      </Dialog>

      <Dialog
        open={startGuardOpen}
        onClose={() => setStartGuardOpen(false)}
        title={t('assessment.openSessionExistsTitle')}
        footer={
          <View className="gap-2 pt-2">
            <Button
              disabled={discarding}
              onPress={() => {
                if (!openSession) return;
                setStartGuardOpen(false);
                router.push(
                  buildGrammarQuizRoute({
                    kind: 'RESUME',
                    sessionId: openSession.id,
                    ...(route.kind !== 'difficulty' && route.curriculumContext
                      ? { curriculumContext: route.curriculumContext }
                      : {}),
                  }),
                );
              }}
            >
              {t('assessment.continueExisting')}
            </Button>
            <Button
              variant="outline"
              loading={discarding}
              onPress={() => void discardOpenSession().then((ok) => {
                setStartGuardOpen(false);
                if (ok) pushCreateQuiz();
              })}
            >
              {t('assessment.discardAndStartNew')}
            </Button>
          </View>
        }
      >
        <Text className="leading-6 text-muted-foreground">
          {t('assessment.openSessionExistsBody')}
        </Text>
      </Dialog>
    </Screen>
  );
}
