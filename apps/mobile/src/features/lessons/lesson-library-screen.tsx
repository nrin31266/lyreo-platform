import { FlashList } from '@shopify/flash-list';
import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Plus, SlidersHorizontal, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InteractionManager, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { cn } from '@/lib/utils';
import {
  buildLessonActivityRoute,
  buildLessonRoute,
  buildPersonalCreateRoute,
  buildPersonalProgressRoute,
} from '@/navigation/routes';
import {
  getLessonCatalog,
  getLessonCategories,
  getLessonChannels,
  getLessonDetail,
  type LessonCatalogFilters,
} from './api';
import { LessonCard, LessonCardSkeleton, playableModesForLesson } from './components/lesson-card';
import { LessonFilterSheet, localizedCategoryName } from './components/lesson-filter-sheet';
import { LessonModePickerSheet } from './components/lesson-mode-picker-sheet';
import { SpinningLoader } from './components/live-status-indicators';
import { consumePendingLearnTab } from './learn-tab-intent';
import {
  buildPersonalStages,
  extractYouTubeLink,
  getPersonalLibrary,
  isPersonalPending,
  savePersonalLesson,
  unsavePersonalLesson,
  upsertPersonalEntryInLibrary,
  type PersonalLessonEntry,
  type PersonalLibrary,
} from './personal-api';
import { PersonalLessons } from './personal-lessons';
import type { LessonCatalogItem } from './types';

const PAGE_SIZE = 12;
const LESSON_LIST_KEY_EXTRACTOR = (item: LessonCatalogItem) => item.id;
const LESSON_LIST_ITEM_TYPE = (item: LessonCatalogItem) => item.sourceType;
const LESSON_LIST_CONTENT_STYLE = { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 24 } as const;

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

function ActivePersonalBanner({
  entry,
  onPress,
}: {
  entry: PersonalLessonEntry;
  onPress: () => void;
}) {
  const { t } = useTranslation('mobile');
  const stage = buildPersonalStages(entry);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="gap-2 rounded-xl border border-border/70 bg-surface px-3.5 py-2.5 active:opacity-80"
    >
      <View className="flex-row items-center gap-2">
        <SpinningLoader size={15} tone="primary" />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-xs font-semibold text-foreground">
            {entry.title}
          </Text>
          <Text variant="micro" numberOfLines={1} className="text-primary">
            {t(stage.currentStepKey)}
          </Text>
        </View>
        <Text variant="micro" numeric className="font-bold text-primary">
          {`${stage.overallPercent}%`}
        </Text>
        <Icon icon={ChevronRight} size={16} tone="muted" accessible={false} />
      </View>
      <ProgressBar value={stage.overallPercent} tone="primary" accessibilityLabel={t(stage.currentStepKey)} />
    </Pressable>
  );
}

export function LessonLibraryScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const focused = useIsFocused();
  const wasFocusedRef = useRef(focused);
  const { activity, tab } = useLocalSearchParams<{ activity?: string; tab?: string }>();
  const routeActivity = activity === 'WATCH' || activity === 'DICTATION' || activity === 'SHADOWING'
    ? activity
    : undefined;
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<LessonCatalogFilters>({ activity: routeActivity });
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftFilters, setDraftFilters] = useState<LessonCatalogFilters>({});
  const [lockedLesson, setLockedLesson] = useState<LessonCatalogItem | null>(null);
  const [modePickerLesson, setModePickerLesson] = useState<LessonCatalogItem | null>(null);
  const q = useDebouncedValue(search, 300);
  const [mine, setMine] = useState(tab === 'mine');
  const [mineMounted, setMineMounted] = useState(tab === 'mine');
  const link = !mine ? extractYouTubeLink(q) : '';
  const showPersonalView = mine || Boolean(link);
  const normalizedFilters = useMemo(() => ({ ...filters, q: q.trim() || undefined }), [filters, q]);

  useEffect(() => {
    if (!focused) return;
    const pendingTab = consumePendingLearnTab();
    const targetTab = tab === 'mine' || pendingTab === 'mine' ? 'mine' : tab === 'explore' || pendingTab === 'explore' ? 'explore' : undefined;
    if (targetTab === 'mine') {
      setSearch('');
      setMine(true);
      setMineMounted(true);
      if (tab) (router as { setParams?: (params: Record<string, unknown>) => void }).setParams?.({ tab: undefined });
    } else if (targetTab === 'explore') {
      setMine(false);
      if (tab) (router as { setParams?: (params: Record<string, unknown>) => void }).setParams?.({ tab: undefined });
    }
  }, [focused, router, tab]);

  useEffect(() => {
    if (mine) setMineMounted(true);
  }, [mine]);

  useEffect(() => {
    setFilters((previous) => (previous.activity === routeActivity ? previous : { ...previous, activity: routeActivity }));
  }, [routeActivity]);

  const activeFilterCount = [
    filters.activity,
    filters.sourceType,
    filters.cefr,
    filters.categoryId,
    filters.channelId,
  ].filter(Boolean).length;

  const categories = useQuery({
    subscribed: focused,
    staleTime: 60_000,
    queryKey: [...queryKeys.lessons.all(), 'categories'],
    queryFn: ({ signal }) => getLessonCategories(client, signal),
  });
  const channels = useQuery({
    subscribed: focused,
    staleTime: 60_000,
    queryKey: [...queryKeys.lessons.all(), 'channels'],
    queryFn: ({ signal }) => getLessonChannels(client, signal),
  });
  const personalShelf = useQuery({
    subscribed: focused,
    staleTime: 10_000,
    queryKey: queryKeys.lessons.personal(''),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getPersonalLibrary(client, '', signal),
    refetchInterval: (query) => (Array.isArray(query.state.data?.items) && query.state.data.items.some(isPersonalPending) ? 2500 : false),
    retry: false,
  });
  const lessons = useInfiniteQuery({
    subscribed: focused,
    enabled: !showPersonalView,
    placeholderData: keepPreviousData,
    queryKey: queryKeys.lessons.list(normalizedFilters),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getLessonCatalog(client, normalizedFilters, pageParam, PAGE_SIZE, signal),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
  });

  const items = useMemo(() => lessons.data?.pages.flatMap((page) => page.items) ?? [], [lessons.data]);
  const personalItems = useMemo(
    () => (Array.isArray(personalShelf.data?.items) ? personalShelf.data.items : []),
    [personalShelf.data],
  );
  const activePersonalEntry = useMemo(
    () => personalItems.find(isPersonalPending) ?? null,
    [personalItems],
  );

  useEffect(() => {
    const returning = !wasFocusedRef.current && focused;
    wasFocusedRef.current = focused;
    if (!returning) return;
    const handle = InteractionManager.runAfterInteractions(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
    });
    return () => handle.cancel();
  }, [focused, queryClient]);

  const toggleSaveMutation = useMutation({
    mutationFn: async ({ lesson, saved }: { lesson: LessonCatalogItem; saved: boolean }) => {
      if (saved) {
        await unsavePersonalLesson(client, lesson.id);
        return { lesson, saved: false };
      }
      await savePersonalLesson(client, lesson.id);
      return { lesson, saved: true };
    },
    onSuccess: ({ lesson, saved }) => {
      queryClient.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), (existing) => {
        if (!existing) return existing;
        if (!saved) {
          return {
            ...existing,
            items: existing.items.filter((item) => item.id !== lesson.id || item.origin === 'CREATED'),
          };
        }
        const entry: PersonalLessonEntry = {
          id: lesson.id,
          title: lesson.title,
          videoId: null,
          startMs: 0,
          endMs: lesson.durationMs ?? 0,
          saved: true,
          state: 'READY',
          imageUrl: lesson.imageUrl,
          cefr: lesson.cefr,
          channelTitle: lesson.channelTitle,
          sourceType: lesson.sourceType,
          origin: 'SAVED',
          sentenceCount: lesson.sentenceCount,
          progressSummary: {
            status: lesson.progress.status,
            completedActivities: lesson.progress.completedActivities,
            totalPracticeActivities: lesson.progress.totalPracticeActivities,
          },
          activityItems: lesson.activityItems ?? [],
        };
        return upsertPersonalEntryInLibrary(existing, entry);
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
    },
  });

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
      void queryClient.prefetchQuery({
        queryKey: queryKeys.lessons.detail(lesson.id),
        queryFn: ({ signal }) => getLessonDetail(client, lesson.id, signal),
        staleTime: 60_000,
      });
      setModePickerLesson(lesson);
      return;
    }
    router.push(buildLessonRoute({ lessonId: lesson.id }));
  }, [client, filters.activity, queryClient, router]);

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

  const exploreHeader = useMemo(() => (
    <View className="gap-2.5 pb-2">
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
      {filters.activity ? (
        <View className="self-start">
          <Chip
            selected
            label={t(`lessons.activities.${filters.activity}`, { defaultValue: filters.activity })}
            icon={<Icon icon={X} size={13} tone="primaryForeground" accessible={false} />}
            onPress={() => setFilters((prev) => ({ ...prev, activity: undefined }))}
          />
        </View>
      ) : null}
    </View>
  ), [activeFilterCount, categoryLabel, channelLabel, filters.activity, filters.categoryId, filters.cefr, filters.channelId, filters.sourceType, t]);

  return (
    <Screen edges={['top']} scroll={false} padded={false}>
      <View className="gap-3 px-4 pb-2.5 pt-3">
        <ScreenHeader title={t('lessons.libraryTitle')} />
        <UnderlineTabs
          value={mine ? 'mine' : 'explore'}
          accessibilityLabel={t('lessons.libraryTitle')}
          options={[
            { value: 'explore', label: t('personal.explore') },
            { value: 'mine', label: t('personal.mine') },
          ]}
          onValueChange={(next) => {
            setMine(next === 'mine');
          }}
        />
        {!mine ? (
          <View className="flex-row items-center gap-2">
            <View className="min-w-0 flex-1">
              <SearchInput
                value={search}
                onChangeText={setSearch}
                maxLength={2048}
                loading={search !== q}
                placeholder={t('lessons.searchPlaceholder')}
                clearLabel={t('lessons.clearSearch')}
              />
            </View>
            {!link ? (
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
            ) : null}
          </View>
        ) : null}

        {activePersonalEntry ? (
          <ActivePersonalBanner
            entry={activePersonalEntry}
            onPress={() => router.push(buildPersonalProgressRoute(activePersonalEntry.id))}
          />
        ) : null}
      </View>

      {link ? (
        <View className="min-h-0 flex-1">
          <PersonalLessons key={link} link={link} />
        </View>
      ) : null}

      {mineMounted ? (
        <View style={{ display: mine ? 'flex' : 'none', flex: 1 }} className="min-h-0">
          <PersonalLessons />
        </View>
      ) : null}

      <View style={{ display: showPersonalView ? 'none' : 'flex', flex: 1 }}>
        <FlashList
          data={items}
          keyExtractor={LESSON_LIST_KEY_EXTRACTOR}
          getItemType={LESSON_LIST_ITEM_TYPE}
          drawDistance={400}
          renderItem={renderLesson}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={exploreHeader}
          ListEmptyComponent={
            lessons.isLoading && items.length === 0 ? (
              <LessonCardSkeleton count={3} />
            ) : lessons.isError ? (
              <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.refetch()} />
            ) : (
              <EmptyState
                title={t('lessons.emptyTitle')}
                message={t('lessons.emptyMessage')}
                action={
                  <Button
                    variant="outline"
                    leftIcon={<Icon icon={Plus} size={16} tone="foreground" accessible={false} />}
                    onPress={() => router.push(buildPersonalCreateRoute())}
                  >
                    {t('personal.createFromYoutube')}
                  </Button>
                }
              />
            )
          }
          ListFooterComponent={
            lessons.isFetchingNextPage ? (
              <LoadingState label={t('lessons.loadingMore')} />
            ) : lessons.isFetchNextPageError ? (
              <ErrorState message={t('lessons.loadFailed')} onRetry={() => void lessons.fetchNextPage()} />
            ) : null
          }
          contentContainerStyle={LESSON_LIST_CONTENT_STYLE}
          onEndReached={() => {
            if (!showPersonalView && lessons.hasNextPage && !lessons.isFetching && !lessons.isFetchNextPageError) {
              void lessons.fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
        />
      </View>

      <LessonModePickerSheet
        open={Boolean(modePickerLesson)}
        onClose={() => setModePickerLesson(null)}
        lesson={modePickerLesson}
        modes={modePickerModes}
        canToggleSave={Boolean(modePickerLesson && !modePickerLesson.locked)}
        saved={Boolean(modePickerLesson && personalItems.some((item) => item.id === modePickerLesson.id && item.saved))}
        saving={toggleSaveMutation.isPending}
        onToggleSave={
          modePickerLesson && !modePickerLesson.locked
            ? () => {
                const isSaved = personalItems.some((item) => item.id === modePickerLesson.id && item.saved);
                toggleSaveMutation.mutate({ lesson: modePickerLesson, saved: isSaved });
              }
            : undefined
        }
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

      {mine && !link ? (
        <AnimatedPressable
          haptic
          accessibilityRole="button"
          accessibilityLabel={t('personal.createFromYoutube')}
          style={{ position: 'absolute', right: 16, bottom: 12, elevation: 4 }}
          className="h-14 w-14 items-center justify-center rounded-full bg-primary shadow-md"
          onPress={() => router.push(buildPersonalCreateRoute())}
        >
          <Icon icon={Plus} size={24} tone="primaryForeground" accessible={false} />
        </AnimatedPressable>
      ) : null}
    </Screen>
  );
}
