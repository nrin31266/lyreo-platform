import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import {
  CheckCircle2,
  Headphones,
  PenLine,
  Play,
  PlayCircle,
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
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { cn } from '@/lib/utils';
import { formatTimeMs } from '@/media/types';
import { buildLessonActivityRoute, buildLessonRoute } from '@/navigation/routes';
import { getLessonCatalog, getLessonCategories, type LessonCatalogFilters } from './api';
import type { LessonActivityQuickItem, LessonCatalogItem } from './types';

const PAGE_SIZE = 12;
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const FORMAT_FILTERS = ['AUDIO_TEXT', 'YOUTUBE'] as const;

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
    (item) => item.activityType === 'WATCH' || item.activityType === 'DICTATION',
  );
}

function defaultActivityForLesson(lesson: LessonCatalogItem): LessonActivityQuickItem | undefined {
  const modes = playableModesForLesson(lesson);
  return modes.find((item) => item.activityType === 'WATCH') ?? modes[0];
}

function LessonThumbnail({ lesson }: { lesson: LessonCatalogItem }) {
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
      {lesson.cefr && lesson.cefr !== 'UNKNOWN' ? (
        <View className="absolute left-1.5 top-1.5 rounded-full bg-surface px-2 py-0.5">
          <Text className="text-[10px] font-bold text-primary">
            {lesson.cefr}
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

const LessonCard = memo(function LessonCard({
  lesson,
  onOpenLesson,
  onOpenActivity,
}: {
  lesson: LessonCatalogItem;
  onOpenLesson: (lesson: LessonCatalogItem) => void;
  onOpenActivity: (lesson: LessonCatalogItem, activity: LessonActivityQuickItem) => void;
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
    <Card className="mb-3 gap-3 border border-border/70" padding="md">
      <AnimatedPressable
        accessibilityRole="button"
        onPress={() => onOpenLesson(lesson)}
        className="flex-row items-start gap-3 active:opacity-80"
      >
        <LessonThumbnail lesson={lesson} />
        <View className="min-w-0 flex-1 gap-1.5">
          <Text variant="subtitle" numberOfLines={2} className="font-bold leading-5 text-foreground">
            {lesson.title}
          </Text>

          <View className="flex-row flex-wrap items-center gap-1.5">
            {lesson.sourceType === 'YOUTUBE' && lesson.cefr && lesson.cefr !== 'UNKNOWN' ? (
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
      </AnimatedPressable>

      {progress > 0 ? (
        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} />
      ) : null}

      {playableModes.length > 0 ? (
        <View className="flex-row gap-2">
          {playableModes.map((mode) => {
            const isWatch = mode.activityType === 'WATCH';
            const completed = mode.status === 'COMPLETED';
            return (
              <Button
                key={mode.id}
                size="sm"
                shape="pill"
                variant={isWatch ? 'default' : 'soft'}
                className="flex-1"
                leftIcon={
                  <Icon
                    icon={isWatch ? PlayCircle : PenLine}
                    size="inline"
                    tone={isWatch ? 'primaryForeground' : 'primary'}
                  />
                }
                rightIcon={
                  completed ? (
                    <Icon
                      icon={CheckCircle2}
                      size="inline"
                      tone={isWatch ? 'primaryForeground' : 'success'}
                    />
                  ) : undefined
                }
                onPress={() => onOpenActivity(lesson, mode)}
              >
                <Text
                  numberOfLines={1}
                  className={cn(
                    'px-0.5 text-xs font-semibold',
                    isWatch ? 'text-primary-foreground' : 'text-primary',
                  )}
                >
                  {t(`lessons.activities.${mode.activityType}`)}
                </Text>
              </Button>
            );
          })}
        </View>
      ) : null}
    </Card>
  );
});

export function LessonLibraryScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<LessonCatalogFilters>({});
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<LessonCatalogFilters>({});
  const [lockedLesson, setLockedLesson] = useState<LessonCatalogItem | null>(null);
  const q = useDebouncedValue(search, 300);
  const normalizedFilters = useMemo(() => ({ ...filters, q: q.trim() || undefined }), [filters, q]);

  const activeFilterCount = [filters.sourceType, filters.cefr, filters.categoryId].filter(Boolean).length;

  const categories = useQuery({
    queryKey: [...queryKeys.lessons.all(), 'categories'],
    queryFn: ({ signal }) => getLessonCategories(client, signal),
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

  const openLesson = useCallback((lesson: LessonCatalogItem) => {
    if (lesson.locked) {
      setLockedLesson(lesson);
      return;
    }
    const primaryActivity = defaultActivityForLesson(lesson);
    if (primaryActivity) {
      router.push(buildLessonActivityRoute({ lessonId: lesson.id, activityId: primaryActivity.id }));
      return;
    }
    router.push(buildLessonRoute({ lessonId: lesson.id }));
  }, [router]);

  const openActivity = useCallback((lesson: LessonCatalogItem, activity: LessonActivityQuickItem) => {
    if (lesson.locked) {
      setLockedLesson(lesson);
      return;
    }
    router.push(buildLessonActivityRoute({ lessonId: lesson.id, activityId: activity.id }));
  }, [router]);

  const categoryLabel = useCallback((id: string) => {
    const category = categories.data?.find((item) => item.id === id);
    if (!category) return id;
    return category.translations[i18n.language] ?? category.translations[i18n.language.split('-')[0]] ?? category.name;
  }, [categories.data, i18n.language]);

  const renderLesson = useCallback(({ item }: { item: LessonCatalogItem }) => (
    <LessonCard lesson={item} onOpenLesson={openLesson} onOpenActivity={openActivity} />
  ), [openActivity, openLesson]);

  const header = (
    <View className="gap-3 pb-3">
      <ScreenHeader title={t('lessons.libraryTitle')} description={t('lessons.librarySubtitle')} />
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
  );

  return (
    <Screen edges={['top']} scroll={false} padded={false}>
      <FlashList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderLesson}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={header}
        ListEmptyComponent={lessons.isLoading ? <LoadingState label={t('lessons.loading')} />
          : lessons.isError ? <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.refetch()} />
            : <EmptyState title={t('lessons.emptyTitle')} message={t('lessons.emptyMessage')} />}
        ListFooterComponent={lessons.isFetchingNextPage ? <LoadingState label={t('lessons.loadingMore')} />
          : lessons.isFetchNextPageError ? <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.fetchNextPage()} /> : null}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24 }}
        onEndReached={() => {
          if (lessons.hasNextPage && !lessons.isFetching && !lessons.isFetchNextPageError) void lessons.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
      />

      <Sheet
        open={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title={t('lessons.filters.filterSheetTitle')}
      >
        <View className="gap-4 pb-2">
          <View className="gap-2">
            <Text variant="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
              {t('lessons.filters.formatLabel')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip
                label={t('lessons.filters.all')}
                selected={!draftFilters.sourceType}
                onPress={() => setDraftFilters((prev) => ({ ...prev, sourceType: undefined }))}
              />
              {FORMAT_FILTERS.map((format) => {
                const isYoutube = format === 'YOUTUBE';
                const selected = draftFilters.sourceType === format;
                return (
                  <Chip
                    key={format}
                    selected={selected}
                    label={t(isYoutube ? 'lessons.filters.formatYoutube' : 'lessons.filters.formatAudioStory')}
                    icon={
                      <Icon
                        icon={isYoutube ? Play : Headphones}
                        size="inline"
                        tone={selected ? 'primaryForeground' : 'muted'}
                        accessible={false}
                      />
                    }
                    onPress={() => setDraftFilters((prev) => ({
                      ...prev,
                      sourceType: prev.sourceType === format ? undefined : format,
                    }))}
                  />
                );
              })}
            </View>
          </View>

          <View className="gap-2">
            <Text variant="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
              {t('lessons.filters.level')}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              <Chip
                label={t('lessons.filters.all')}
                selected={!draftFilters.cefr}
                onPress={() => setDraftFilters((prev) => ({ ...prev, cefr: undefined }))}
              />
              {CEFR_LEVELS.map((level) => (
                <Chip
                  key={level}
                  label={level}
                  selected={draftFilters.cefr === level}
                  onPress={() => setDraftFilters((prev) => ({
                    ...prev,
                    cefr: prev.cefr === level ? undefined : level,
                  }))}
                />
              ))}
            </View>
          </View>

          {(categories.data?.length ?? 0) > 0 ? (
            <View className="gap-2">
              <Text variant="caption" className="font-semibold uppercase tracking-wider text-muted-foreground">
                {t('lessons.filters.category')}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <Chip
                  label={t('lessons.filters.all')}
                  selected={!draftFilters.categoryId}
                  onPress={() => setDraftFilters((prev) => ({ ...prev, categoryId: undefined }))}
                />
                {(categories.data ?? []).map((category) => {
                  const name = category.translations[i18n.language] ?? category.translations[i18n.language.split('-')[0]] ?? category.name;
                  return (
                    <Chip
                      key={category.id}
                      label={t('lessons.categoryCount', { label: name, count: category.lessonCount })}
                      selected={draftFilters.categoryId === category.id}
                      onPress={() => setDraftFilters((prev) => ({
                        ...prev,
                        categoryId: prev.categoryId === category.id ? undefined : category.id,
                      }))}
                    />
                  );
                })}
              </View>
            </View>
          ) : categories.isError ? (
            <ErrorState message={t('lessons.categoriesFailed')} onRetry={() => void categories.refetch()} />
          ) : null}

          <View className="flex-row gap-2 pt-2">
            <Button variant="outline" className="flex-1" onPress={resetFilterSheet}>
              <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-foreground">
                {t('lessons.filters.filterReset')}
              </Text>
            </Button>
            <Button className="flex-1" onPress={applyFilterSheet}>
              <Text numberOfLines={1} className="px-0.5 text-sm font-semibold text-primary-foreground">
                {t('lessons.filters.filterApply')}
              </Text>
            </Button>
          </View>
        </View>
      </Sheet>

      <UpgradePromptSheet
        open={Boolean(lockedLesson)}
        onClose={() => setLockedLesson(null)}
        featureLabel={lockedLesson?.title}
        error={lockedLesson ? new ApiError({
          kind: 'forbidden',
          code: 'FEATURE_ENTITLEMENT_REQUIRED',
          featureKey: lockedLesson.requiredFeatureKey ?? undefined,
        }) : null}
      />
    </Screen>
  );
}
