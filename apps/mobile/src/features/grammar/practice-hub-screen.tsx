import { useRouter } from 'expo-router';
import { ArrowRight, BarChart3, BookOpen, FileText, History, Play } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { resolveSessionRemainingWindow } from '@/features/assessment/components/assessment-session-card';
import { useAssessmentSessions } from '@/features/assessment/assessment-queries';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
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

export function PracticeHubScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const entitlements = useEntitlements();

  const [domainTab, setDomainTab] = useState<PracticeDomainTab>('grammar');
  const [browseMode, setBrowseMode] = useState<GrammarBrowseMode>('topic');
  const [lockedItem, setLockedItem] = useState<GrammarCatalogItem | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const openSessionsQuery = useAssessmentSessions(
    { domain: 'grammar', status: 'OPEN', size: 1 },
    { enabled: domainTab === 'grammar' },
  );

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
  const openSession = openSessionsQuery.data?.items[0] ?? null;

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
      { value: 'topic' as const, label: t('grammar.modes.topic'), icon: BookOpen },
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
      <View className="min-h-[68px] flex-row items-center gap-3 rounded-2xl border border-border/70 bg-surface px-3.5 py-2.5">
        <Skeleton className="h-10 w-10 rounded-xl" />
        <View className="flex-1 gap-1.5">
          <Skeleton className="h-4 w-2/5 rounded-md" />
          <Skeleton className="h-3 w-3/4 rounded-md" />
        </View>
      </View>
    ) : openSession ? (
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`${t('grammar.resumeBannerTitle')}: ${openSession.title}`}
        onPress={() => router.push(buildGrammarQuizRoute({ kind: 'RESUME', sessionId: openSession.id }))}
        className="min-h-[68px] flex-row items-center gap-3 rounded-2xl border border-border/70 bg-primary-subtle px-3.5 py-2.5"
      >
        <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
          <Icon icon={Play} size="inline" tone="primary" accessible={false} importantForAccessibility="no" />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="subtitle" className="text-primary-subtle-foreground">
              {t('grammar.resumeBannerTitle')}
            </Text>
            {openRemainingLabel ? (
              <Badge tone="primary" label={openRemainingLabel} />
            ) : null}
          </View>
          <Text variant="body" className="font-semibold text-primary-subtle-foreground" numberOfLines={1}>
            {openSession.title}
          </Text>
          <Text variant="caption" className="text-primary-subtle-foreground/80">
            {t('grammar.resumeBannerAction')}
          </Text>
        </View>
        <Icon
          icon={ArrowRight}
          tone="primary"
          accessible={false}
          importantForAccessibility="no"
        />
      </AnimatedPressable>
    ) : (
      <View className="min-h-[68px] flex-row items-center gap-3 rounded-2xl border border-border/70 bg-surface px-3.5 py-2.5">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="subtitle" className="text-foreground">
            {t('grammar.spotlightTitle')}
          </Text>
          <Text variant="caption" className="leading-4 text-muted-foreground" numberOfLines={2}>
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
    grammarModeOptions,
    handleSpotlightQuickPart5,
    openRemainingLabel,
    openSession,
    openSessionsQuery.isPending,
    router,
    t,
  ]);

  const toeicHeader = useMemo(
    () => (
      <View className="gap-1 pb-2">
        <SectionHeader title={t('grammar.toeicPart5LiveHeading')} />
        <Text variant="caption" className="text-muted-foreground">
          {t('grammar.toeicPart5LiveSubtitle')}
        </Text>
      </View>
    ),
    [t],
  );

  const toeicFooter = useMemo(
    () => (
      <View className="pt-3">
        <Card variant="subtle" className="flex-row items-center gap-3 rounded-2xl p-3.5">
          <Mascot mood="timer-rush" size="sm" />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="subtitle" className="text-foreground">
              {t('grammar.toeicNextWaveTitle')}
            </Text>
            <Text variant="caption" className="leading-5 text-muted-foreground">
              {t('grammar.toeicNextWaveBody')}
            </Text>
          </View>
        </Card>
      </View>
    ),
    [t],
  );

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
          <Text variant="h1" accessibilityRole="header">{t('tabs.practiceTitle')}</Text>
          <IconButton
            accessibilityLabel={t('grammar.historyAction')}
            variant="surface"
            size="sm"
            icon={<Icon icon={History} size="inline" tone="primary" />}
            onPress={() => router.push(buildGrammarHistoryRoute())}
          />
        </View>

        <UnderlineTabs
          value={domainTab}
          options={domainOptions}
          onValueChange={setDomainTab}
          accessibilityLabel={t('tabs.practiceTitle')}
        />
      </View>

      {domainTab === 'toeic' ? (
        <FlatList
          data={difficultyItems}
          keyExtractor={(item) => `toeic-p5-${item.level}`}
          refreshing={manualRefreshing}
          onRefresh={() => void handleRefresh()}
          contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
          ListHeaderComponent={toeicHeader}
          ListFooterComponent={toeicFooter}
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
            difficultyQuery.isLoading ? (
              <GrammarListSkeleton rows={4} />
            ) : difficultyQuery.isError ? (
              <ErrorState
                message={t(grammarErrorKey(difficultyQuery.error))}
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
      ) : isDifficultyMode ? (
        <FlatList
          data={difficultyItems}
          keyExtractor={(item) => `difficulty-${item.level}`}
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
    </Screen>
  );
}
