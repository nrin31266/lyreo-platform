import { FlashList } from '@shopify/flash-list';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Headphones, Lock, PlayCircle } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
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
import { formatTimeMs } from '@/media/types';
import { buildLessonRoute } from '@/navigation/routes';
import { getLessonCatalog, getLessonCategories, type LessonCatalogFilters } from './api';
import type { LessonCatalogItem } from './types';

const PAGE_SIZE = 12;
const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
const SOURCE_TYPES = ['TEXT', 'AUDIO', 'YOUTUBE'] as const;
const ACTIVITY_TYPES = ['WATCH', 'DICTATION', 'SHADOWING'] as const;

function useDebouncedValue(value: string, delayMs: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

const LessonCard = memo(function LessonCard({
  lesson,
  onPress,
}: {
  lesson: LessonCatalogItem;
  onPress: (lesson: LessonCatalogItem) => void;
}) {
  const { t } = useTranslation('mobile');
  const progress = lesson.progress.status === 'COMPLETED' ? 100 : lesson.progress.totalPracticeActivities > 0
    ? (lesson.progress.completedActivities / lesson.progress.totalPracticeActivities) * 100
    : 0;

  return (
    <Card onPress={() => onPress(lesson)} haptic className="mb-3 gap-3" padding="lg">
      <View className="flex-row items-start gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary-subtle">
          <Icon icon={lesson.sourceType === 'TEXT' ? PlayCircle : Headphones} tone="primary" size={22} />
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row items-start gap-2">
            <Text variant="h3" className="min-w-0 flex-1">{lesson.title}</Text>
            {lesson.locked ? <Icon icon={Lock} tone="muted" size={17} /> : null}
          </View>
          {lesson.description ? (
            <Text variant="caption" numberOfLines={2}>{lesson.description}</Text>
          ) : null}
          {lesson.channelTitle || lesson.durationMs != null ? (
            <Text variant="caption">{[lesson.channelTitle, lesson.durationMs != null ? formatTimeMs(lesson.durationMs) : null].filter(Boolean).join(' · ')}</Text>
          ) : null}
        </View>
      </View>

      <View className="flex-row flex-wrap gap-1.5">
        {lesson.cefr ? <Badge tone="primary" label={lesson.cefr} /> : null}
        <Badge tone="outline" label={t(`lessons.sources.${lesson.sourceType}`)} />
        {lesson.requiredFeatureKey === 'lesson.plus-lessons' ? <Badge tone="primary" label={t('lessons.plus')} /> : null}
        {lesson.progress.status !== 'NOT_STARTED' ? (
          <Badge tone={lesson.progress.status === 'COMPLETED' ? 'success' : 'outline'} label={t(`lessons.status.${lesson.progress.status}`)} />
        ) : null}
        {lesson.activities.map((activity) => (
          <Badge key={activity} tone="outline" label={t(`lessons.activities.${activity}`)} />
        ))}
      </View>

      <View className="gap-1.5">
        <View className="flex-row justify-between gap-2">
          <Text variant="caption">{t('lessons.progress')}</Text>
          <Text variant="caption" numeric>
            {t('lessons.activityCount', {
              completed: lesson.progress.completedActivities,
              total: lesson.progress.totalPracticeActivities,
            })}
          </Text>
        </View>
        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} />
      </View>
    </Card>
  );
});

function FilterRow({
  label,
  values,
  value,
  labelFor,
  onChange,
}: {
  label: string;
  values: readonly string[];
  value?: string;
  labelFor: (value: string) => string;
  onChange: (value?: string) => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className="gap-1.5">
      <Text variant="micro" className="font-bold uppercase tracking-wider">{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-4">
        <Chip label={t('lessons.filters.all')} selected={!value} onPress={() => onChange(undefined)} />
        {values.map((item) => (
          <Chip key={item} label={labelFor(item)} selected={value === item} onPress={() => onChange(item)} />
        ))}
      </ScrollView>
    </View>
  );
}

export function LessonLibraryScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<LessonCatalogFilters>({});
  const [lockedLesson, setLockedLesson] = useState<LessonCatalogItem | null>(null);
  const q = useDebouncedValue(search, 300);
  const normalizedFilters = useMemo(() => ({ ...filters, q: q.trim() || undefined }), [filters, q]);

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

  const openLesson = useCallback((lesson: LessonCatalogItem) => {
    if (lesson.locked) {
      setLockedLesson(lesson);
      return;
    }
    router.push(buildLessonRoute({ lessonId: lesson.id }));
  }, [router]);
  const renderLesson = useCallback(({ item }: { item: LessonCatalogItem }) => (
    <LessonCard lesson={item} onPress={openLesson} />
  ), [openLesson]);

  const header = (
    <View className="gap-4 pb-4">
      <ScreenHeader title={t('lessons.libraryTitle')} description={t('lessons.librarySubtitle')} />
      <SearchInput
        value={search}
        onChangeText={setSearch}
        maxLength={200}
        loading={search !== q}
        placeholder={t('lessons.searchPlaceholder')}
        clearLabel={t('lessons.clearSearch')}
      />
      <FilterRow
        label={t('lessons.filters.category')}
        values={(categories.data ?? []).map((category) => category.id)}
        value={filters.categoryId}
        labelFor={(id) => {
          const category = categories.data?.find((item) => item.id === id);
          if (!category) return id;
          const label = category.translations[i18n.language] ?? category.translations[i18n.language.split('-')[0]] ?? category.name;
          return t('lessons.categoryCount', { label, count: category.lessonCount });
        }}
        onChange={(categoryId) => setFilters((current) => ({ ...current, categoryId }))}
      />
      {categories.isError ? <ErrorState message={t('lessons.categoriesFailed')} onRetry={() => void categories.refetch()} /> : null}
      <FilterRow label={t('lessons.filters.level')} values={CEFR_LEVELS} value={filters.cefr} labelFor={(value) => value} onChange={(cefr) => setFilters((current) => ({ ...current, cefr }))} />
      <FilterRow label={t('lessons.filters.source')} values={SOURCE_TYPES} value={filters.sourceType} labelFor={(value) => value === 'TEXT' ? t('lessons.sources.TEXT') : value === 'AUDIO' ? t('lessons.sources.AUDIO') : t('lessons.sources.YOUTUBE')} onChange={(sourceType) => setFilters((current) => ({ ...current, sourceType }))} />
      <FilterRow label={t('lessons.filters.activity')} values={ACTIVITY_TYPES} value={filters.activity} labelFor={(value) => value === 'WATCH' ? t('lessons.activities.WATCH') : value === 'DICTATION' ? t('lessons.activities.DICTATION') : t('lessons.activities.SHADOWING')} onChange={(activity) => setFilters((current) => ({ ...current, activity }))} />
    </View>
  );

  return (
    <Screen edges={['top']} scroll={false} padded={false}>
      <FlashList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderLesson}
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
