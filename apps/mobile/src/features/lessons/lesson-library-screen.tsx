import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  CheckCircle2,
  ChevronRight,
  Headphones,
  Play,
  Route,
  SlidersHorizontal,
  X,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { AccessBadge, CefrBadge } from '@/components/study/study-badges';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { cn } from '@/lib/utils';
import { formatTimeMs } from '@/media/types';
import { APP_ROUTES, buildLessonActivityRoute, buildLessonRoute } from '@/navigation/routes';
import {
  getLessonCatalog,
  getLessonCategories,
  getLessonChannels,
  type LessonCatalogFilters,
} from './api';
import { LessonFilterSheet, localizedCategoryName } from './components/lesson-filter-sheet';
import { LessonModePickerSheet, activityModeIcon } from './components/lesson-mode-picker-sheet';
import type { LessonActivityQuickItem, LessonCatalogItem } from './types';

const PAGE_SIZE = 12;
const LESSON_LIST_KEY_EXTRACTOR = (item: LessonCatalogItem) => item.id;
const LESSON_LIST_ITEM_TYPE = (item: LessonCatalogItem) => item.sourceType;
const LESSON_LIST_CONTENT_STYLE = { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 } as const;

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

function playableModesForLesson(lesson: LessonCatalogItem): LessonActivityQuickItem[] {
  return (lesson.activityItems ?? []).filter(
    (item) =>
      item.activityType === 'WATCH'
      || item.activityType === 'DICTATION'
      || item.activityType === 'SHADOWING',
  );
}

const LessonThumbnail = memo(function LessonThumbnail({ lesson }: { lesson: LessonCatalogItem }) {
  const { t } = useTranslation('mobile');
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const isYoutube = lesson.sourceType === 'YOUTUBE';
  const durationLabel = lesson.durationMs != null ? formatTimeMs(lesson.durationMs) : null;

  if (lesson.imageUrl && failedUri !== lesson.imageUrl) {
    return (
      <View className="relative h-[86px] w-[118px] shrink-0 overflow-hidden rounded-xl border border-border/50 bg-muted">
        <Image
          source={{ uri: lesson.imageUrl }}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
          recyclingKey={lesson.id}
          onError={() => setFailedUri(lesson.imageUrl ?? null)}
          style={{ width: '100%', height: '100%' }}
        />
        {isYoutube ? (
          <View className="absolute left-1.5 top-1.5 flex-row items-center gap-1 rounded-full bg-destructive px-2 py-0.5">
            <Icon icon={Play} size={10} tone="primaryForeground" accessible={false} />
            <Text numberOfLines={1} className="text-[10px] font-bold text-destructive-foreground">
              {t('lessons.sources.YOUTUBE')}
            </Text>
          </View>
        ) : null}
        {durationLabel ? (
          <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
            <Text numeric className="text-[10px] font-semibold text-foreground">
              {durationLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  if (isYoutube) {
    return (
      <View className="relative h-[86px] w-[118px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-destructive/20 bg-destructive/10">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-destructive">
          <Icon icon={Play} size={18} tone="primaryForeground" accessible={false} />
        </View>
        <View className="absolute left-1.5 top-1.5 rounded-full bg-destructive px-2 py-0.5">
          <Text numberOfLines={1} className="text-[10px] font-bold text-destructive-foreground">
            {t('lessons.sources.YOUTUBE')}
          </Text>
        </View>
        {durationLabel ? (
          <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
            <Text numeric className="text-[10px] font-semibold text-foreground">
              {durationLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // Unified editorial Audio cover for AUDIO and TEXT lessons without artwork
  return (
    <View className="relative h-[86px] w-[118px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-primary/15 bg-primary-subtle/75">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-surface">
          <Icon icon={Headphones} size={20} tone="primary" accessible={false} />
        </View>
        {durationLabel ? (
          <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
            <Text numeric className="text-[10px] font-semibold text-foreground">
              {durationLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
});

const LessonCard = memo(function LessonCard({
  lesson,
  onSelectLesson,
}: {
  lesson: LessonCatalogItem;
  onSelectLesson: (lesson: LessonCatalogItem) => void;
}) {
  const { t } = useTranslation('mobile');
  const playableModes = useMemo(() => playableModesForLesson(lesson), [lesson]);
  const progress = lesson.progress.status === 'COMPLETED'
    ? 100
    : lesson.progress.totalPracticeActivities > 0
      ? (lesson.progress.completedActivities / lesson.progress.totalPracticeActivities) * 100
      : 0;
  const metaParts = [
    lesson.channelTitle,
    lesson.sourceType !== 'YOUTUBE' && lesson.sentenceCount > 0
      ? t('lessons.sentenceCount', { count: lesson.sentenceCount })
      : null,
  ].filter(Boolean);

  return (
    <Card className="mb-3 border border-border/70" padding="md">
      <Pressable
        accessibilityRole="button"
        onPress={() => onSelectLesson(lesson)}
        className="gap-3 active:opacity-80"
      >
        <View className="flex-row items-start gap-3">
          <LessonThumbnail lesson={lesson} />
          <View className="min-w-0 flex-1 gap-1.5">
            <Text variant="subtitle" numberOfLines={2} className="font-bold leading-5 text-foreground">
              {lesson.title}
            </Text>

            <View className="flex-row flex-wrap items-center gap-1.5">
              {lesson.cefr && lesson.cefr !== 'UNKNOWN' ? (
                <CefrBadge level={lesson.cefr} />
              ) : null}
              {lesson.requiredFeatureKey === 'lesson.plus-lessons' || lesson.locked ? (
                <AccessBadge
                  plan={lesson.requiredFeatureKey === 'lesson.plus-lessons' ? 'PLUS' : 'FREE'}
                  locked={lesson.locked}
                />
              ) : null}
              {lesson.progress.status === 'COMPLETED' ? (
                <Badge
                  tone="success"
                  label={t('lessons.status.COMPLETED')}
                  icon={<Icon icon={CheckCircle2} size={11} tone="success" accessible={false} />}
                />
              ) : lesson.progress.status === 'IN_PROGRESS' ? (
                <Badge tone="primary" label={t('lessons.status.IN_PROGRESS')} />
              ) : null}
            </View>

            {metaParts.length > 0 ? (
              <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
                {metaParts.join(' · ')}
              </Text>
            ) : null}
          </View>
        </View>

        {playableModes.length > 0 || progress > 0 ? (
          <View className="gap-2 border-t border-border/45 pt-2.5">
            {progress > 0 ? (
              <ProgressBar
                value={progress}
                tone={lesson.progress.status === 'COMPLETED' ? 'success' : 'primary'}
                accessibilityLabel={t('lessons.progress')}
              />
            ) : null}

            {playableModes.length > 0 ? (
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row items-center gap-3">
                  {playableModes.map((mode) => {
                    const ModeIcon = activityModeIcon(mode.activityType);
                    const isCompleted = mode.status === 'COMPLETED';
                    const isInProgress = mode.status === 'IN_PROGRESS';
                    const statusLabel = isCompleted
                      ? '✓'
                      : mode.totalItems > 0 && mode.activityType !== 'WATCH'
                        ? `${mode.completedItems}/${mode.totalItems}`
                        : null;
                    return (
                      <View key={mode.id} className="flex-row items-center gap-1">
                        <Icon
                          icon={ModeIcon}
                          size={13}
                          tone={isCompleted ? 'success' : isInProgress ? 'primary' : 'muted'}
                          accessible={false}
                        />
                        <Text
                          variant="micro"
                          numberOfLines={1}
                          className={cn(
                            'font-medium',
                            isCompleted
                              ? 'font-semibold text-success'
                              : isInProgress
                                ? 'font-semibold text-primary'
                                : 'text-muted-foreground',
                          )}
                        >
                          {t(`lessons.tabs.${mode.activityType}`)}
                        </Text>
                        {statusLabel ? (
                          <Text
                            variant="micro"
                            numeric
                            className={cn(
                              'text-[11px] font-bold',
                              isCompleted ? 'text-success' : 'text-primary',
                            )}
                          >
                            {statusLabel}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
                <Icon icon={ChevronRight} size={16} tone="muted" accessible={false} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>
    </Card>
  );
});

export function LessonLibraryScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const router = useRouter();
  const { activity } = useLocalSearchParams<{ activity?: string }>();
  const routeActivity = activity === 'WATCH' || activity === 'DICTATION' || activity === 'SHADOWING'
    ? activity : undefined;
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<LessonCatalogFilters>({ activity: routeActivity });
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<LessonCatalogFilters>({});
  const [lockedLesson, setLockedLesson] = useState<LessonCatalogItem | null>(null);
  const [modePickerLesson, setModePickerLesson] = useState<LessonCatalogItem | null>(null);
  const q = useDebouncedValue(search, 300);
  const normalizedFilters = useMemo(() => ({ ...filters, q: q.trim() || undefined }), [filters, q]);

  useEffect(() => {
    setFilters((previous) => previous.activity === routeActivity ? previous : { ...previous, activity: routeActivity });
  }, [routeActivity]);

  const activeFilterCount = [filters.activity, filters.sourceType, filters.cefr, filters.categoryId, filters.channelId].filter(Boolean).length;

  const categories = useQuery({
    queryKey: [...queryKeys.lessons.all(), 'categories'],
    queryFn: ({ signal }) => getLessonCategories(client, signal),
  });
  const channels = useQuery({
    queryKey: [...queryKeys.lessons.all(), 'channels'],
    queryFn: ({ signal }) => getLessonChannels(client, signal),
  });
  const lessons = useInfiniteQuery({
    queryKey: queryKeys.lessons.list(normalizedFilters),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getLessonCatalog(client, normalizedFilters, pageParam, PAGE_SIZE, signal),
    getNextPageParam: (lastPage) => lastPage.hasMore ? lastPage.page + 1 : undefined,
  });
  const items = useMemo(() => lessons.data?.pages.flatMap((page) => page.items) ?? [], [lessons.data]);

  const openFilterSheet = useCallback(() => {
    setDraftFilters(filters);
    setFilterSheetOpen(true);
  }, [filters]);

  const applyFilterSheet = useCallback(() => {
    setFilters(draftFilters);
    setFilterSheetOpen(false);
  }, [draftFilters]);

  const resetFilterSheet = useCallback(() => {
    setDraftFilters({});
  }, []);

  const handleSelectLesson = useCallback((lesson: LessonCatalogItem) => {
    if (lesson.locked) {
      setLockedLesson(lesson);
      return;
    }
    const modes = playableModesForLesson(lesson);
    const target = filters.activity && modes.find((mode) => mode.activityType === filters.activity);
    if (target) {
      router.push(buildLessonActivityRoute({ lessonId: lesson.id, activityId: target.id }));
      return;
    }
    if (modes.length > 0) {
      setModePickerLesson(lesson);
      return;
    }
    router.push(buildLessonRoute({ lessonId: lesson.id }));
  }, [filters.activity, router]);

  const handleSelectModeFromPicker = useCallback((activityId: string) => {
    if (!modePickerLesson) return;
    const lessonId = modePickerLesson.id;
    setModePickerLesson(null);
    router.push(buildLessonActivityRoute({ lessonId, activityId }));
  }, [modePickerLesson, router]);

  const categoryLabel = useCallback((id: string) => {
    const category = categories.data?.find((item) => item.id === id);
    return category ? localizedCategoryName(category, i18n.language) : id;
  }, [categories.data, i18n.language]);

  const channelLabel = useCallback((channelId: string) => {
    const found = channels.data?.find((item) => item.channelId === channelId);
    return found?.title ?? channelId;
  }, [channels.data]);

  const renderLesson = useCallback(({ item }: { item: LessonCatalogItem }) => (
    <LessonCard lesson={item} onSelectLesson={handleSelectLesson} />
  ), [handleSelectLesson]);

  const modePickerModes = useMemo(
    () => (modePickerLesson ? playableModesForLesson(modePickerLesson) : []),
    [modePickerLesson],
  );
  const lockedLessonError = useMemo(
    () =>
      lockedLesson
        ? new ApiError({
            kind: 'forbidden',
            code: 'FEATURE_ENTITLEMENT_REQUIRED',
            featureKey: lockedLesson.requiredFeatureKey ?? undefined,
          })
        : null,
    [lockedLesson],
  );

  const header = useMemo(() => (
    <View className="gap-3 pb-3">
      <ScreenHeader title={t('lessons.libraryTitle')} />
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('curriculum.title')}
        accessibilityHint={t('lessons.browsePathsHint')}
        onPress={() => router.push(APP_ROUTES.curriculum)}
        className="min-h-14 flex-row items-center gap-3 rounded-md bg-primary-subtle px-3 py-2"
      >
        <Icon icon={Route} tone="primary" />
        <View className="min-w-0 flex-1">
          <Text variant="subtitle" className="text-primary-subtle-foreground">{t('curriculum.title')}</Text>
          <Text variant="caption" className="text-primary-subtle-foreground">{t('lessons.browsePathsHint')}</Text>
        </View>
        <Icon icon={ChevronRight} tone="primary" />
      </AnimatedPressable>
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <SearchInput
            value={search}
            onChangeText={setSearch}
            maxLength={200}
            loading={search !== q}
            placeholder={t('lessons.searchPlaceholder')}
            clearLabel={t('lessons.clearSearch')}
          />
        </View>
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={t('lessons.filters.filterButton')}
          onPress={openFilterSheet}
          className={cn(
            'h-12 min-w-12 flex-row items-center justify-center gap-1.5 rounded-xl border px-3',
            activeFilterCount > 0 ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
          )}
        >
          <Icon
            icon={SlidersHorizontal}
            size={18}
            tone={activeFilterCount > 0 ? 'primary' : 'foreground'}
            accessible={false}
          />
          {activeFilterCount > 0 ? (
            <View className="h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5">
              <Text variant="micro" numeric className="font-bold text-primary-foreground">
                {activeFilterCount}
              </Text>
            </View>
          ) : null}
        </AnimatedPressable>
      </View>

      {activeFilterCount > 0 ? (
        <View className="flex-row flex-wrap items-center gap-1.5">
          {filters.sourceType ? (
            <Chip
              selected
              label={filters.sourceType === 'YOUTUBE' ? t('lessons.filters.formatYoutube') : t('lessons.filters.formatAudioStory')}
              icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
              onPress={() => setFilters((prev) => ({ ...prev, sourceType: undefined }))}
            />
          ) : null}
          {filters.cefr ? (
            <Chip
              selected
              label={filters.cefr}
              icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
              onPress={() => setFilters((prev) => ({ ...prev, cefr: undefined }))}
            />
          ) : null}
          {filters.categoryId ? (
            <Chip
              selected
              label={categoryLabel(filters.categoryId)}
              icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
              onPress={() => setFilters((prev) => ({ ...prev, categoryId: undefined }))}
            />
          ) : null}
          {filters.channelId ? (
            <Chip
              selected
              label={channelLabel(filters.channelId)}
              icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
              onPress={() => setFilters((prev) => ({ ...prev, channelId: undefined }))}
            />
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => setFilters({})}
            className="min-h-9 justify-center px-2"
          >
            <Text variant="caption" className="font-semibold text-primary">
              {t('lessons.filters.filterReset')}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  ), [activeFilterCount, categoryLabel, channelLabel, filters.categoryId, filters.cefr, filters.channelId, filters.sourceType, openFilterSheet, q, router, search, t]);

  return (
    <Screen edges={['top']} scroll={false} padded={false}>
      <FlashList
        data={items}
        keyExtractor={LESSON_LIST_KEY_EXTRACTOR}
        getItemType={LESSON_LIST_ITEM_TYPE}
        drawDistance={400}
        renderItem={renderLesson}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={<>
          {header}
          {filters.activity ? <View className="mb-3 self-start">
            <Chip selected label={t(`lessons.activities.${filters.activity}`, { defaultValue: filters.activity })}
              icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
              onPress={() => setFilters((prev) => ({ ...prev, activity: undefined }))} />
          </View> : null}
        </>}
        ListEmptyComponent={lessons.isLoading ? <LoadingState label={t('lessons.loading')} />
          : lessons.isError ? <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.refetch()} />
            : <EmptyState title={t('lessons.emptyTitle')} message={t('lessons.emptyMessage')} />}
        ListFooterComponent={lessons.isFetchingNextPage ? <LoadingState label={t('lessons.loadingMore')} />
          : lessons.isFetchNextPageError ? <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.fetchNextPage()} /> : null}
        contentContainerStyle={LESSON_LIST_CONTENT_STYLE}
        onEndReached={() => {
          if (lessons.hasNextPage && !lessons.isFetching && !lessons.isFetchNextPageError) void lessons.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
      />

      <LessonModePickerSheet
        open={Boolean(modePickerLesson)}
        onClose={() => setModePickerLesson(null)}
        lesson={modePickerLesson}
        modes={modePickerModes}
        onSelectMode={handleSelectModeFromPicker}
      />

      <LessonFilterSheet
        open={filterSheetOpen}
        draft={draftFilters}
        categories={categories.data ?? []}
        categoriesError={categories.isError}
        onRetryCategories={() => void categories.refetch()}
        channels={channels.data ?? []}
        channelsError={channels.isError}
        onRetryChannels={() => void channels.refetch()}
        onChangeDraft={setDraftFilters}
        onReset={resetFilterSheet}
        onApply={applyFilterSheet}
        onClose={() => setFilterSheetOpen(false)}
      />

      <UpgradePromptSheet
        open={Boolean(lockedLesson)}
        onClose={() => setLockedLesson(null)}
        featureLabel={lockedLesson?.title}
        error={lockedLessonError}
      />
    </Screen>
  );
}
