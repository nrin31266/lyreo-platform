import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ChevronRight,
  Clock,
  FileText,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react-native';
import { memo, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AccessBadge } from '@/components/study/study-badges';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { discardAssessmentSession } from '@/features/assessment/assessment-api';
import { clearAssessmentDraft } from '@/features/assessment/assessment-draft-store';
import { resolveSessionRemainingWindow } from '@/features/assessment/components/assessment-session-card';
import type { AssessmentSessionHistory } from '@/features/assessment/assessment-types';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { ToeicCatalogSkeleton } from './toeic-skeleton';
import { cn } from '@/lib/utils';
import { buildToeicDetailRoute, buildToeicSessionRoute } from '@/navigation/toeic-route';
import {
  isToeicCatalogLocked,
  toeicCatalogAccess,
  toeicErrorKey,
  toeicMinutes,
  toeicModeKey,
} from '../toeic-presentation';
import { useOpenToeicSessions, useToeicCatalogFilters, useToeicCatalogInfinite } from '../toeic-queries';
import type { ToeicCatalogItem } from '../toeic-types';
import { LISTENING_SECONDS, READING_SECONDS } from '../toeic-wall-clock';
import { ToeicModeSheet } from './toeic-mode-sheet';

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function ToeicAccessBadge({ item }: { item: ToeicCatalogItem }) {
  return (
    <AccessBadge
      plan={item.accessMode === 'FEATURE' ? 'PLUS' : 'FREE'}
      locked={item.locked}
    />
  );
}

export function ToeicResumeBanner({
  session,
  onResume,
  onDiscard,
  discarding = false,
  titleOverride,
}: {
  session: AssessmentSessionHistory;
  onResume: () => void;
  onDiscard?: () => void;
  discarding?: boolean;
  titleOverride?: string;
}) {
  const { t } = useTranslation('mobile');
  const nowMs = Date.now();
  const remaining = resolveSessionRemainingWindow(session, nowMs);
  if (remaining.expired) return null;

  let subtitle: string;
  let isExamTimeExpired = false;
  if (session.mode === 'FULL_TEST') {
    const createdMs = Date.parse(session.createdAt);
    const expiresMs = Date.parse(session.expiresAt ?? '');
    if (!Number.isNaN(createdMs) && !Number.isNaN(expiresMs)) {
      const deadlineMs = Math.min(createdMs + (LISTENING_SECONDS + READING_SECONDS) * 1000, expiresMs);
      const diffMs = deadlineMs - nowMs;
      if (diffMs <= 0) {
        isExamTimeExpired = true;
        subtitle = `${t(toeicModeKey(session.mode))} · ${t('toeic.examTimeExpiredPendingSubmit')}`;
      } else {
        const totalMinutes = Math.ceil(diffMs / 60_000);
        const hours = Math.floor(totalMinutes / 60);
        const minutes = totalMinutes % 60;
        const time = hours
          ? t('grammar.remainingTimeHoursMinutes', { hours, minutes })
          : t('grammar.remainingTimeMinutes', { minutes: Math.max(1, minutes) });
        subtitle = `${t(toeicModeKey(session.mode))} · ${t('toeic.resumeWindow', { time })}`;
      }
    } else {
      const time = remaining.hours
        ? t('grammar.remainingTimeHoursMinutes', { hours: remaining.hours, minutes: remaining.minutes })
        : t('grammar.remainingTimeMinutes', { minutes: Math.max(1, remaining.minutes) });
      subtitle = `${t(toeicModeKey(session.mode))} · ${t('toeic.resumeWindow', { time })}`;
    }
  } else {
    subtitle = `${t(toeicModeKey(session.mode))} · ${t('toeic.practiceInProgress')}`;
  }

  return (
    <View
      className={cn(
        'flex-row items-center gap-3 rounded-lg border px-3.5 py-2.5',
        isExamTimeExpired ? 'border-warning/35 bg-warning-subtle' : 'border-primary/20 bg-primary-subtle',
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${titleOverride ?? session.title}: ${subtitle}`}
        onPress={onResume}
        className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80"
      >
        <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-surface-elevated">
          <Icon
            icon={Play}
            size="control"
            tone={isExamTimeExpired ? 'warning' : 'primary'}
            accessible={false}
            importantForAccessibility="no"
          />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text
            variant="body"
            className={cn('font-bold', isExamTimeExpired ? 'text-warning-subtle-foreground' : 'text-primary-subtle-foreground')}
            numberOfLines={1}
          >
            {titleOverride ?? session.title}
          </Text>
          <Text
            variant="caption"
            numeric
            className={isExamTimeExpired ? 'text-warning-subtle-foreground/85' : 'text-primary-subtle-foreground/80'}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        </View>
      </Pressable>
      <View className="flex-row items-center gap-1">
        {onDiscard ? (
          <IconButton
            size="sm"
            variant="ghost"
            disabled={discarding}
            accessibilityLabel={t('assessment.discardSession')}
            icon={<Icon icon={Trash2} size="inline" tone="muted" />}
            onPress={onDiscard}
          />
        ) : null}
        <Button
          size="sm"
          disabled={discarding}
          accessibilityLabel={isExamTimeExpired ? t('toeic.submit') : t('toeic.resume')}
          leftIcon={isExamTimeExpired ? undefined : <Icon icon={Play} size="inline" tone="primaryForeground" />}
          onPress={onResume}
        >
          {isExamTimeExpired ? t('toeic.submit') : t('vocabularyPractice.resumeBannerCta')}
        </Button>
      </View>
    </View>
  );
}

const keyForTest = (item: ToeicCatalogItem) => item.id;

const ToeicHubTestCard = memo(function ToeicHubTestCard({
  item,
  onDetail,
  onMockTest,
  onPractice,
}: {
  item: ToeicCatalogItem;
  onDetail: (item: ToeicCatalogItem) => void;
  onMockTest: (item: ToeicCatalogItem) => void;
  onPractice: (item: ToeicCatalogItem) => void;
}) {
  const { t } = useTranslation('mobile');
  const minutes = toeicMinutes(item);
  const attempts = item.attemptCount ?? 0;
  const openId = item.openSessionId;

  return (
    <Card padding="md" className="flex-1 gap-3 border border-border/70">
      <Pressable
        accessibilityRole="button"
        onPress={() => onDetail(item)}
        className="gap-2 active:opacity-80"
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1 flex-row items-center gap-2">
            {item.year ? (
              <View className="shrink-0 rounded-md bg-muted px-2 py-0.5">
                <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                  {item.year}
                </Text>
              </View>
            ) : null}
            <Text variant="subtitle" className="min-w-0 flex-1 text-foreground" numberOfLines={1}>
              {item.title}
            </Text>
          </View>
          <View className="shrink-0 flex-row items-center gap-1.5">
            {item.accessMode === 'FEATURE' || item.locked ? <ToeicAccessBadge item={item} /> : null}
            <Icon icon={ChevronRight} size="inline" tone="muted" />
          </View>
        </View>

        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <View className="flex-row items-center gap-1">
            <Icon icon={FileText} size="inline" tone="muted" accessible={false} />
            <Text variant="caption" numeric className="text-muted-foreground">
              {item.questionCount}
            </Text>
          </View>
          {minutes > 0 ? (
            <View className="flex-row items-center gap-1">
              <Icon icon={Clock} size="inline" tone="muted" accessible={false} />
              <Text variant="caption" numeric className="text-muted-foreground">
                {t('toeic.minutesCompact', { count: minutes })}
              </Text>
            </View>
          ) : null}
          {openId ? (
            <View className="flex-row items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5">
              <Icon icon={Play} size="inline" tone="primary" accessible={false} />
              <Text variant="micro" className="font-semibold text-primary-subtle-foreground">
                {t('toeic.inProgressBanner')}
              </Text>
            </View>
          ) : attempts > 0 ? (
            <>
              <View className="flex-row items-center gap-1 rounded-full bg-success-subtle px-2 py-0.5">
                <Icon icon={Trophy} size="inline" tone="success" accessible={false} />
                <Text variant="caption" numeric className="font-semibold text-success-subtle-foreground">
                  {item.bestTotalScaledScore != null
                    ? `${item.bestTotalScaledScore}/990`
                    : `${item.bestAccuracyPercent ?? 0}%`}
                </Text>
              </View>
              <View className="flex-row items-center gap-1">
                <Icon icon={RotateCcw} size="inline" tone="muted" accessible={false} />
                <Text variant="caption" numeric className="text-muted-foreground">
                  {attempts}
                </Text>
              </View>
            </>
          ) : null}
        </View>
      </Pressable>

      <View className="flex-row gap-2 pt-0.5">
        {openId || item.type === 'FULL_TEST' ? (
          <Button
            size="sm"
            variant={openId ? 'soft' : 'default'}
            className="min-h-10 flex-1"
            accessibilityLabel={t(openId ? 'toeic.continueDraft' : 'toeic.mockTest')}
            leftIcon={<Icon icon={Play} size="inline" tone={openId ? 'primary' : 'primaryForeground'} />}
            onPress={() => onMockTest(item)}
          >
            <Text
              numberOfLines={1}
              className={`px-1 text-sm font-semibold ${openId ? 'text-primary-subtle-foreground' : 'text-primary-foreground'}`}
            >
              {t(openId ? 'toeic.continueDraft' : 'toeic.mockTest')}
            </Text>
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          className="min-h-10 flex-1"
          accessibilityLabel={t('toeic.practiceParts')}
          leftIcon={<Icon icon={SlidersHorizontal} size="inline" tone="primary" />}
          onPress={() => onPractice(item)}
        >
          <Text numberOfLines={1} className="px-1 text-sm font-semibold text-foreground">
            {t('toeic.practiceParts')}
          </Text>
        </Button>
      </View>
    </Card>
  );
});

export function ToeicHubTab({ quickPart5 }: { quickPart5: ReactNode }) {
  const { t } = useTranslation(['mobile', 'common']);
  const { width } = useWindowDimensions();
  const isWide = width >= 768;
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const target = gate?.status === 'ready' ? gate.profile.profile?.toeicTargetScore : null;

  const [selectedYear, setSelectedYear] = useState<number | undefined>(undefined);
  const [practiceTarget, setPracticeTarget] = useState<ToeicCatalogItem | null>(null);
  const [paywallItem, setPaywallItem] = useState<ToeicCatalogItem | null>(null);
  const [discardTarget, setDiscardTarget] = useState<AssessmentSessionHistory | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [discardError, setDiscardError] = useState<unknown>(null);

  const filterMetadata = useToeicCatalogFilters();
  const catalogQuery = useToeicCatalogInfinite(
    useMemo(
      () => ({
        ...(selectedYear != null ? { year: selectedYear } : {}),
      }),
      [selectedYear],
    ),
  );
  const { refetch: refetchCatalog, dataUpdatedAt: catalogUpdatedAt } = catalogQuery;
  const openSessions = useOpenToeicSessions();
  const { refetch: refetchOpenSessions, dataUpdatedAt: openSessionsUpdatedAt } = openSessions;
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      if (Date.now() - openSessionsUpdatedAt > 15_000) {
        void refetchOpenSessions();
      }
      if (Date.now() - catalogUpdatedAt > 30_000) {
        void refetchCatalog();
      }
    }, [catalogUpdatedAt, openSessionsUpdatedAt, refetchCatalog, refetchOpenSessions]),
  );

  const confirmDiscard = useCallback(async () => {
    if (!discardTarget || discarding) return;
    setDiscarding(true);
    setDiscardError(null);
    try {
      await discardAssessmentSession(client, discardTarget.id);
      await clearAssessmentDraft(resolveBaseUrl(), learnerId, discardTarget.id).catch(() => undefined);
      setDiscardTarget(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('toeic') });
      await queryClient.invalidateQueries({ queryKey: queryKeys.toeic.all() });
    } catch (failure) {
      setDiscardError(failure);
      setDiscardTarget(null);
    } finally {
      setDiscarding(false);
    }
  }, [client, discardTarget, discarding, learnerId, queryClient]);

  const items = useMemo(
    () => catalogQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [catalogQuery.data],
  );
  const collections = useMemo(
    () => (filterMetadata.data?.collections ?? []).filter((c) => c.year != null),
    [filterMetadata.data?.collections],
  );
  const sessions = useMemo(
    () => openSessions.data?.items.filter((session) =>
      !session.expiresAt || Date.parse(session.expiresAt) > Date.now()) ?? [],
    [openSessions.data],
  );
  const resume = sessions[0];

  const onDetail = useCallback(
    (item: ToeicCatalogItem) => router.push(buildToeicDetailRoute({ testId: item.id })),
    [router],
  );

  const onMockTest = useCallback(
    (item: ToeicCatalogItem) => {
      if (isToeicCatalogLocked(item)) {
        setPaywallItem(item);
        return;
      }
      if (item.openSessionId) {
        router.push(buildToeicSessionRoute({ kind: 'RESUME', sessionId: item.openSessionId }));
        return;
      }
      if (item.type !== 'FULL_TEST') {
        setPracticeTarget(item);
        return;
      }
      router.push(
        buildToeicSessionRoute({
          kind: 'CREATE_FULL_TEST',
          testId: item.id,
          title: item.title,
          listeningDurationSeconds: item.listeningDurationSeconds ?? LISTENING_SECONDS,
          readingDurationSeconds: item.readingDurationSeconds ?? READING_SECONDS,
        }),
      );
    },
    [router],
  );

  const onPractice = useCallback((item: ToeicCatalogItem) => {
    if (isToeicCatalogLocked(item)) {
      setPaywallItem(item);
      return;
    }
    setPracticeTarget(item);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: ToeicCatalogItem }) => (
      <View className={isWide ? 'flex-1 p-1.5' : 'pb-3'}>
        <ToeicHubTestCard
          item={item}
          onDetail={onDetail}
          onMockTest={onMockTest}
          onPractice={onPractice}
        />
      </View>
    ),
    [isWide, onDetail, onMockTest, onPractice],
  );

  const isLoading = catalogQuery.isPending && items.length === 0;
  const isError = catalogQuery.isError && items.length === 0;
  const isFiltered = selectedYear != null;

  return (
    <>
      <FlashList
        data={items}
        keyExtractor={keyForTest}
        numColumns={isWide ? 2 : 1}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        refreshing={manualRefreshing}
        onRefresh={() => {
          setManualRefreshing(true);
          void Promise.all([
            filterMetadata.refetch(),
            catalogQuery.refetch(),
            openSessions.refetch(),
          ]).finally(() => setManualRefreshing(false));
        }}
        onEndReached={() => {
          if (catalogQuery.hasNextPage && !catalogQuery.isFetchingNextPage) {
            void catalogQuery.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        ListHeaderComponent={
          <View className="gap-3 pb-3 pt-1">
            {discardError ? (
              <AlertBanner tone="error" message={t(toeicErrorKey(discardError), { seconds: 30 })} />
            ) : null}
            {resume ? (
              <ToeicResumeBanner
                session={resume}
                discarding={discarding}
                onDiscard={() => setDiscardTarget(resume)}
                onResume={() => router.push(buildToeicSessionRoute({ kind: 'RESUME', sessionId: resume.id }))}
              />
            ) : null}

            <View className="flex-row items-center justify-between gap-2 pt-1">
              <Text variant="h2" accessibilityRole="header">
                {t('toeic.collectionsTitle')}
              </Text>
              {target != null ? (
                <View className="flex-row items-center gap-1 rounded-full border border-border/70 bg-surface px-2.5 py-1">
                  <Icon icon={Target} size="inline" tone="primary" accessible={false} />
                  <Text variant="caption" numeric className="font-semibold text-foreground">
                    {target}
                  </Text>
                </View>
              ) : null}
            </View>

            {collections.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="border-border"
                style={{ borderBottomWidth: StyleSheet.hairlineWidth }}
                contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 2 }}
              >
                <AnimatedPressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: selectedYear === undefined }}
                  onPress={() => setSelectedYear(undefined)}
                  style={{ marginRight: 20 }}
                  className="relative min-h-10 justify-center px-0.5 pb-2.5 pt-1"
                >
                  <Text
                    numberOfLines={1}
                    className={cn(
                      'text-sm',
                      selectedYear === undefined ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
                    )}
                  >
                    {t('toeic.allCollections')}
                  </Text>
                  {selectedYear === undefined ? (
                    <View className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-primary" />
                  ) : null}
                </AnimatedPressable>
                {collections.map((collection, index) => {
                  const active = selectedYear === collection.year;
                  const isLast = index === collections.length - 1;
                  return (
                    <AnimatedPressable
                      key={collection.year ?? 'other'}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      onPress={() =>
                        setSelectedYear((prev) =>
                          prev === collection.year ? undefined : (collection.year ?? undefined),
                        )
                      }
                      style={{ marginRight: isLast ? 4 : 20 }}
                      className="relative min-h-10 justify-center px-0.5 pb-2.5 pt-1"
                    >
                      <View className="flex-row items-center gap-1.5">
                        <Text
                          numberOfLines={1}
                          numeric
                          className={cn(
                            'text-sm',
                            active ? 'font-bold text-primary' : 'font-medium text-muted-foreground',
                          )}
                        >
                          {collection.year}
                        </Text>
                        <View
                          className={cn(
                            'rounded-full px-1.5 py-0.5',
                            active ? 'bg-primary-subtle' : 'bg-muted',
                          )}
                        >
                          <Text
                            variant="micro"
                            numeric
                            className={cn(
                              'font-semibold',
                              active ? 'text-primary' : 'text-muted-foreground',
                            )}
                          >
                            {collection.testCount}
                          </Text>
                        </View>
                      </View>
                      {active ? (
                        <View className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-primary" />
                      ) : null}
                    </AnimatedPressable>
                  );
                })}
              </ScrollView>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          isLoading ? (
            <ToeicCatalogSkeleton showFilters={false} />
          ) : isError ? (
            <ErrorState
              message={t(toeicErrorKey(catalogQuery.error), { seconds: 30 })}
              onRetry={() => void catalogQuery.refetch()}
            />
          ) : isFiltered ? (
            <EmptyState
              title={t('toeic.emptyFiltered')}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => setSelectedYear(undefined)}
                >
                  {t('toeic.resetFilter')}
                </Button>
              }
            />
          ) : (
            <EmptyState title={t('toeic.emptyCatalog')} />
          )
        }
        ListFooterComponent={
          <View className="gap-4 py-4">
            {catalogQuery.hasNextPage ? (
              <Button
                variant="outline"
                loading={catalogQuery.isFetchingNextPage}
                onPress={() => void catalogQuery.fetchNextPage()}
              >
                {t('toeic.more')}
              </Button>
            ) : null}
            <View className="gap-3 pt-2">
              <SectionHeader title={t('toeic.part5')} />
              {quickPart5}
            </View>
          </View>
        }
      />

      <ToeicModeSheet item={practiceTarget} onClose={() => setPracticeTarget(null)} />

      {paywallItem ? (
        <UpgradePromptSheet
          open
          onClose={() => setPaywallItem(null)}
          featureAccess={toeicCatalogAccess(paywallItem)}
          featureLabel={paywallItem.title}
        />
      ) : null}

      <Dialog
        open={discardTarget !== null}
        onClose={() => setDiscardTarget(null)}
        title={t('assessment.discardConfirmTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              disabled={discarding}
              onPress={() => setDiscardTarget(null)}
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
    </>
  );
}
