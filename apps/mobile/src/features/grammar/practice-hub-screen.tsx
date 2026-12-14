import { useFocusEffect, useRouter } from 'expo-router';
import { BarChart3, BookOpenText, FileText, History, Play, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { discardAssessmentSession } from '@/features/assessment/assessment-api';
import { clearAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import { resolveSessionRemainingWindow } from '@/features/assessment/components/assessment-session-card';
import { useAssessmentSessions } from '@/features/assessment/assessment-queries';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { ToeicHubTab } from '@/features/toeic/components/toeic-hub-tab';
import { buildToeicHistoryRoute } from '@/navigation/toeic-route';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import {
  buildGrammarCatalogRoute,
  buildGrammarHistoryRoute,
  buildGrammarQuizRoute,
} from '@/navigation/grammar-route';
import { spacing } from '@/theme';
import { GrammarCatalogRow } from './components/grammar-catalog-row';
import { GrammarDifficultyCard } from './components/grammar-difficulty-card';
import { GrammarListSkeleton } from './components/grammar-list-skeleton';
import {
  difficultyLevelTitle,
  grammarErrorKey,
  grammarTitle,
  isGrammarCatalogLocked,
} from './grammar-presentation';
import {
  useGrammarCatalogInfinite,
  useGrammarDifficultyLevels,
} from './grammar-queries';
import type { GrammarCatalogItem, GrammarDifficultyLevel } from './grammar-types';

type PracticeDomainTab = 'grammar' | 'toeic';
type GrammarBrowseMode = 'topic' | 'difficulty' | 'bank';

type TopicListEntry =
  | { kind: 'section'; key: string; title: string }
  | { kind: 'item'; key: string; item: GrammarCatalogItem; isFirst: boolean; isLast: boolean };

function toGroupedEntries(items: GrammarCatalogItem[]): TopicListEntry[] {
  return items.map((item, idx) => ({
    kind: 'item' as const,
    key: item.id,
    item,
    isFirst: idx === 0,
    isLast: idx === items.length - 1,
  }));
}

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function PracticeHubScreen({ selection }: {
  selection?: { domain: PracticeDomainTab; onChange: (domain: PracticeDomainTab) => void };
}) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width / fontScale < 480;
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const entitlements = useEntitlements();

  const [localTab, setLocalTab] = useState<PracticeDomainTab>('grammar');
  const domainTab = selection?.domain ?? localTab;
  const [toeicMounted, setToeicMounted] = useState(domainTab === 'toeic');
  useEffect(() => {
    if (domainTab === 'toeic') setToeicMounted(true);
  }, [domainTab]);
  const [browseMode, setBrowseMode] = useState<GrammarBrowseMode>('topic');
  const [lockedItem, setLockedItem] = useState<GrammarCatalogItem | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [discardTargetId, setDiscardTargetId] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<unknown>(null);

  const openSessionsQuery = useAssessmentSessions(
    { domain: 'grammar', status: 'OPEN', size: 5 },
    { enabled: domainTab === 'grammar' },
  );
  const { refetch: refetchOpenSessions, dataUpdatedAt: openSessionsUpdatedAt } = openSessionsQuery;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      if (domainTab === 'grammar' && Date.now() - openSessionsUpdatedAt > 15_000) {
        void refetchOpenSessions();
      }
    }, [domainTab, openSessionsUpdatedAt, refetchOpenSessions]),
  );

  const confirmDiscard = useCallback(async () => {
    if (!discardTargetId || discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await discardAssessmentSession(client, discardTargetId);
      await clearAssessmentDraft(resolveBaseUrl(), learnerId, discardTargetId).catch(() => undefined);
      setDiscardTargetId(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('grammar') });
    } catch (failure) {
      setDiscardError(failure);
      setDiscardTargetId(null);
    } finally {
      setDiscarding(false);
    }
  }, [client, discardTargetId, discarding, learnerId, queryClient]);

  const catalogKind = browseMode === 'bank' ? 'bank' : 'topic';
  const catalogQuery = useGrammarCatalogInfinite(
    { kind: catalogKind, size: 30 },
    { enabled: domainTab === 'grammar' && browseMode !== 'difficulty' },
  );
  const difficultyQuery = useGrammarDifficultyLevels(
    domainTab === 'toeic' || domainTab === 'grammar',
  );

  const catalogItems = useMemo(
    () => catalogQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [catalogQuery.data],
  );
  const difficultyItems = difficultyQuery.data ?? [];
  const openSession =
    (openSessionsQuery.data?.items ?? []).find(
      (item) => !resolveSessionRemainingWindow(item).expired,
    ) ?? null;

  const groupedTopicRows = useMemo<TopicListEntry[]>(() => {
    if (browseMode !== 'topic' || catalogItems.length === 0) return [];
    const core = catalogItems.filter((item) => (item.orderIndex ?? 0) <= 10);
    const practice = catalogItems.filter((item) => (item.orderIndex ?? 0) > 10);
    if (core.length > 0 && practice.length > 0) {
      return [
        { kind: 'section', key: 'sec-core', title: t('grammar.sections.core') },
        ...toGroupedEntries(core),
        { kind: 'section', key: 'sec-practice', title: t('grammar.sections.practice') },
        ...toGroupedEntries(practice),
      ];
    }
    return toGroupedEntries(catalogItems);
  }, [browseMode, catalogItems, t]);

  const bankRows = useMemo<TopicListEntry[]>(
    () => (browseMode === 'bank' ? toGroupedEntries(catalogItems) : []),
    [browseMode, catalogItems],
  );

  const domainOptions = useMemo(
    () => [
      { value: 'grammar' as const, label: t('grammar.tabs.grammar') },
      { value: 'toeic' as const, label: t('grammar.tabs.toeic') },
    ],
    [t],
  );

  const grammarModeOptions = useMemo(
    () => [
      { value: 'topic' as const, label: t('grammar.modes.topic'), icon: BookOpenText },
      { value: 'difficulty' as const, label: t('grammar.modes.difficulty'), icon: BarChart3 },
      { value: 'bank' as const, label: t('grammar.modes.bank'), icon: FileText },
    ],
    [t],
  );

  const handleOpenCatalog = useCallback(
    (item: GrammarCatalogItem) => {
      if (isGrammarCatalogLocked(item, entitlements)) {
        setLockedItem(item);
        return;
      }
      router.push(
        buildGrammarCatalogRoute({
          kind: item.kind,
          catalogId: item.id,
        }),
      );
    },
    [entitlements, router],
  );

  const handleOpenDifficulty = useCallback(
    (item: GrammarDifficultyLevel) => {
      router.push(
        buildGrammarCatalogRoute({
          kind: 'difficulty',
          level: item.level,
        }),
      );
    },
    [router],
  );

  const handleQuickStartDifficulty = useCallback(
    (item: GrammarDifficultyLevel) => {
      if (item.questionCount <= 0) return;
      const limit = Math.min(10, item.questionCount);
      const title = `${t('grammar.part5DifficultyPrefix')} · ${difficultyLevelTitle(item, i18n.language)}`;
      router.push(
        buildGrammarQuizRoute({
          kind: 'CREATE_DIFFICULTY',
          level: item.level,
          limit,
          mode: 'STUDY',
          title,
        }),
      );
    },
    [i18n.language, router, t],
  );

  const handleSpotlightQuickPart5 = useCallback(() => {
    const preferred =
      difficultyItems.find((item) => item.level === 3 && item.questionCount > 0) ??
      difficultyItems.find((item) => item.questionCount > 0);
    if (preferred) {
      handleQuickStartDifficulty(preferred);
      return;
    }
    setBrowseMode('difficulty');
  }, [difficultyItems, handleQuickStartDifficulty]);

  const quickPart5 = useMemo(() => difficultyItems.map((item, index) => (
    <GrammarDifficultyCard
      key={item.level}
      item={item}
      grouped
      isFirst={index === 0}
      isLast={index === difficultyItems.length - 1}
      onPress={handleOpenDifficulty}
      onQuickStart={handleQuickStartDifficulty}
    />
  )), [difficultyItems, handleOpenDifficulty, handleQuickStartDifficulty]);

  const handleLoadMore = useCallback(() => {
    if (catalogQuery.hasNextPage && !catalogQuery.isFetchingNextPage) {
      void catalogQuery.fetchNextPage();
    }
  }, [catalogQuery]);

  const handleRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      const jobs: Promise<unknown>[] = [difficultyQuery.refetch()];
      if (domainTab === 'grammar') {
        jobs.push(openSessionsQuery.refetch());
        if (browseMode !== 'difficulty') jobs.push(catalogQuery.refetch());
      }
      await Promise.all(jobs);
    } finally {
      setManualRefreshing(false);
    }
  }, [browseMode, catalogQuery, difficultyQuery, domainTab, openSessionsQuery]);

  const openRemainingLabel = useMemo(() => {
    if (!openSession) return null;
    const window = resolveSessionRemainingWindow(openSession);
    if (window.expired) return null;
    return window.hours > 0
      ? t('grammar.remainingTimeHoursMinutes', { hours: window.hours, minutes: window.minutes })
      : t('grammar.remainingTimeMinutes', { minutes: Math.max(1, window.minutes) });
  }, [openSession, t]);

  const grammarHeader = useMemo(() => {
    const heroCard = openSessionsQuery.isPending ? (
      <View className="min-h-[68px] flex-row items-center gap-3 rounded-lg border border-border/70 bg-surface px-3.5 py-2.5">
        <Skeleton className="h-10 w-10 rounded-md" />
        <View className="flex-1 gap-1.5">
          <Skeleton className="h-4 w-2/5 rounded-sm" />
          <Skeleton className="h-3 w-3/4 rounded-sm" />
        </View>
      </View>
    ) : openSession ? (
      <View className="gap-2">
        {discardError ? (
          <AlertBanner tone="error" message={t(grammarErrorKey(discardError))} />
        ) : null}
        <View className={stackActions
          ? 'gap-2 rounded-lg border border-primary/20 bg-primary-subtle p-3'
          : 'flex-row items-center gap-3 rounded-lg border border-primary/20 bg-primary-subtle px-3.5 py-2.5'}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${t('grammar.resumeBannerTitle')}: ${openSession.title}`}
            onPress={() => router.push(buildGrammarQuizRoute({ kind: 'RESUME', sessionId: openSession.id }))}
            className={stackActions ? 'flex-row items-center gap-3 active:opacity-80' : 'min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80'}
          >
            <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-elevated">
              <Icon icon={Play} size="control" tone="primary" accessible={false} importantForAccessibility="no" />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="body" className="font-bold text-primary-subtle-foreground" numberOfLines={1}>
                {openSession.title}
              </Text>
              <Text variant="caption" className="text-primary-subtle-foreground/80" numberOfLines={1}>
                {t('grammar.resumeBannerTitle')}
                {openRemainingLabel ? ` · ${openRemainingLabel}` : ''}
              </Text>
            </View>
          </Pressable>
          <View className="flex-row items-center justify-end gap-1">
            <IconButton
              size="sm"
              variant="ghost"
              disabled={discarding}
              accessibilityLabel={t('assessment.discardSession')}
              icon={<Icon icon={Trash2} size="inline" tone="muted" />}
              onPress={() => setDiscardTargetId(openSession.id)}
            />
            <Button
              size="sm"
              disabled={discarding}
              leftIcon={<Icon icon={Play} size="inline" tone="primaryForeground" />}
              onPress={() => router.push(buildGrammarQuizRoute({ kind: 'RESUME', sessionId: openSession.id }))}
            >
              {t('vocabularyPractice.resumeBannerCta')}
            </Button>
          </View>
        </View>
      </View>
    ) : (
      <View className={stackActions
        ? 'gap-2.5 rounded-lg border border-border/70 bg-surface p-3'
        : 'flex-row items-center gap-3 rounded-lg border border-border/70 bg-surface px-3.5 py-2.5'}>
        <View className={stackActions ? 'gap-1' : 'min-w-0 flex-1 gap-1'}>
          <Text variant="subtitle" className="text-foreground">
            {t('grammar.spotlightTitle')}
          </Text>
          <Text variant="caption" className="text-muted-foreground">
            {t('grammar.spotlightBody')}
          </Text>
        </View>
        <Button
          size="sm"
          leftIcon={<Icon icon={Play} size="inline" tone="primaryForeground" />}
          onPress={handleSpotlightQuickPart5}
        >
          {t('grammar.quickPart5Cta')}
        </Button>
      </View>
    );

    return (
      <View className="gap-2.5 pb-1.5">
        {heroCard}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 pr-2"
        >
          {grammarModeOptions.map((opt) => {
            const selected = browseMode === opt.value;
            return (
              <Chip
                key={opt.value}
                label={opt.label}
                selected={selected}
                icon={
                  <Icon
                    icon={opt.icon}
                    size="inline"
                    tone={selected ? 'primaryForeground' : 'muted'}
                    accessible={false}
                    importantForAccessibility="no"
                  />
                }
                onPress={() => setBrowseMode(opt.value)}
              />
            );
          })}
        </ScrollView>
      </View>
    );
  }, [
    browseMode,
    discardError,
    discarding,
    grammarModeOptions,
    handleSpotlightQuickPart5,
    openRemainingLabel,
    openSession,
    openSessionsQuery.isPending,
    stackActions,
    router,
    t,
  ]);

  const isDifficultyMode = browseMode === 'difficulty';
  const isLoading = isDifficultyMode ? difficultyQuery.isLoading : catalogQuery.isLoading;
  const isError = isDifficultyMode ? difficultyQuery.isError : catalogQuery.isError;
  const error = isDifficultyMode ? difficultyQuery.error : catalogQuery.error;

  const listEntries = browseMode === 'topic' ? groupedTopicRows : bankRows;
  const lockedFeature = lockedItem?.requiredFeatureKey
    ? entitlements.getFeature(lockedItem.requiredFeatureKey)
    : undefined;

  return (
    <Screen scroll={false} edges={['top']} contentWidth="catalog">
      <View className="gap-1.5 pb-1.5">
        <View className="flex-row items-center justify-between gap-2">
          <Text variant="h1" className="min-w-0 flex-1" accessibilityRole="header">{t('tabs.practiceTitle')}</Text>
          <IconButton
            accessibilityLabel={t(domainTab === 'toeic' ? 'toeic.history' : 'grammar.historyAction')}
            variant="surface"
            size="sm"
            icon={<Icon icon={History} size="inline" tone="primary" />}
            onPress={() => router.push(domainTab === 'toeic' ? buildToeicHistoryRoute() : buildGrammarHistoryRoute())}
          />
        </View>

        <UnderlineTabs
          value={domainTab}
          options={domainOptions}
          onValueChange={selection?.onChange ?? setLocalTab}
          accessibilityLabel={t('tabs.practiceTitle')}
        />
      </View>

      {toeicMounted ? (
        <View style={{ display: domainTab === 'toeic' ? 'flex' : 'none', flex: 1 }}>
          <ToeicHubTab quickPart5={quickPart5} />
        </View>
      ) : null}

      <View style={{ display: domainTab === 'grammar' ? 'flex' : 'none', flex: 1 }}>
        {isDifficultyMode ? (
          <FlatList
            data={difficultyItems}
            keyExtractor={(item) => `difficulty-${item.level}`}
            showsVerticalScrollIndicator={false}
            refreshing={manualRefreshing}
            onRefresh={() => void handleRefresh()}
            contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
            ListHeaderComponent={grammarHeader}
            renderItem={({ item, index }) => (
              <GrammarDifficultyCard
                item={item}
                grouped
                isFirst={index === 0}
                isLast={index === difficultyItems.length - 1}
                onPress={handleOpenDifficulty}
                onQuickStart={handleQuickStartDifficulty}
              />
            )}
            ListEmptyComponent={
              isLoading ? (
                <GrammarListSkeleton rows={4} />
              ) : isError ? (
                <ErrorState
                  message={t(grammarErrorKey(error))}
                  onRetry={() => void difficultyQuery.refetch()}
                />
              ) : (
                <EmptyState
                  title={t('grammar.emptyTitle')}
                  message={t('grammar.emptyMessage')}
                  icon={<Mascot mood="empty-chest" size="sm" />}
                />
              )
            }
          />
        ) : (
          <FlatList
            data={listEntries}
            keyExtractor={(entry) => entry.key}
            showsVerticalScrollIndicator={false}
            refreshing={manualRefreshing}
            onRefresh={() => void handleRefresh()}
            onEndReached={handleLoadMore}
            onEndReachedThreshold={0.4}
            contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
            ListHeaderComponent={grammarHeader}
            renderItem={({ item: entry }) => {
              if (entry.kind === 'section') {
                return (
                  <View className="pb-1.5 pt-2.5">
                    <SectionHeader title={entry.title} />
                  </View>
                );
              }
              return (
                <GrammarCatalogRow
                  item={entry.item}
                  grouped
                  isFirst={entry.isFirst}
                  isLast={entry.isLast}
                  locked={isGrammarCatalogLocked(entry.item, entitlements)}
                  onPress={handleOpenCatalog}
                />
              );
            }}
            ListFooterComponent={
              catalogQuery.isFetchingNextPage ? (
                <View className="py-4">
                  <LoadingState label={t('grammar.loadingMore')} />
                </View>
              ) : null
            }
            ListEmptyComponent={
              isLoading ? (
                <GrammarListSkeleton rows={4} />
              ) : isError ? (
                <ErrorState
                  message={t(grammarErrorKey(error))}
                  onRetry={() => void catalogQuery.refetch()}
                />
              ) : (
                <EmptyState
                  title={t('grammar.emptyTitle')}
                  message={t('grammar.emptyMessage')}
                  icon={<Mascot mood="empty-chest" size="sm" />}
                />
              )
            }
          />
        )}
      </View>

      <UpgradePromptSheet
        open={lockedItem !== null}
        onClose={() => setLockedItem(null)}
        featureAccess={
          lockedItem
            ? lockedFeature ?? {
                featureKey: lockedItem.requiredFeatureKey ?? 'grammar.advanced',
                tier: entitlements.tier ?? 'FREE',
                granted: false,
                lockReason: (lockedItem.lockReason as 'FEATURE_GRANT_REQUIRED' | 'FEATURE_UNAVAILABLE' | 'QUOTA_EXCEEDED' | null) ?? 'FEATURE_GRANT_REQUIRED',
                limitType: 'GRANT',
                limit: null,
                used: null,
                remaining: null,
                resetAt: null,
              }
            : null
        }
        featureLabel={lockedItem ? grammarTitle(lockedItem, i18n.language) : undefined}
      />

      <Dialog
        open={discardTargetId !== null}
        onClose={() => setDiscardTargetId(null)}
        title={t('assessment.discardConfirmTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={discarding}
              onPress={() => setDiscardTargetId(null)}
            >
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              loading={discarding}
              onPress={() => void confirmDiscard()}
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
    </Screen>
  );
}
