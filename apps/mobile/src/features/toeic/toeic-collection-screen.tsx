import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ToeicCatalogSkeleton } from './components/toeic-skeleton';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';
import { buildToeicDetailRoute, type ToeicCollectionRoute } from '@/navigation/toeic-route';
import { ToeicAccessBadge } from './components/toeic-hub-tab';
import { toeicErrorKey, toeicMinutes, type ToeicCatalogAccessFilter } from './toeic-presentation';
import { useOpenToeicSessions, useToeicCatalogInfinite } from './toeic-queries';
import type { ToeicCatalogItem } from './toeic-types';

const keyForTest = (item: ToeicCatalogItem) => item.id;

const ToeicCollectionTestRow = memo(function ToeicCollectionTestRow({
  item,
  index,
  inProgress,
  isFirst,
  isLast,
  onOpen,
}: {
  item: ToeicCatalogItem;
  index: number;
  inProgress: boolean;
  isFirst: boolean;
  isLast: boolean;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const minutes = toeicMinutes(item);
  const subtitle = minutes
    ? t('toeic.metadata', { count: item.questionCount, minutes })
    : t('toeic.questionCount', { count: item.questionCount });

  return (
    <AnimatedPressable
      accessibilityRole="button"
      onPress={() => onOpen(item.id)}
      className={cn(
        'min-h-16 flex-row items-center gap-3 border-x border-border/70 bg-surface px-3.5 py-3 active:opacity-80',
        isFirst && 'rounded-t-lg border-t',
        isLast ? 'rounded-b-lg border-b' : 'border-b border-b-border/40',
      )}
    >
      <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted/70">
        <Text variant="caption" numeric className="font-bold text-foreground">
          {String(index + 1).padStart(2, '0')}
        </Text>
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="body" className="font-semibold text-foreground" numberOfLines={2}>
          {item.title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-0.5">
          <Text variant="caption" numeric className="text-muted-foreground">
            {subtitle}
          </Text>
          {inProgress ? (
            <Text variant="caption" className="font-semibold text-primary">
              · {t('toeic.open')}
            </Text>
          ) : null}
        </View>
      </View>
      <ToeicAccessBadge item={item} />
      <Icon icon={ChevronRight} tone="muted" size="inline" />
    </AnimatedPressable>
  );
});

export function ToeicCollectionScreen({ route }: { route: ToeicCollectionRoute }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const [accessFilter, setAccessFilter] = useState<ToeicCatalogAccessFilter>('all');

  const serverFilter = useMemo(() => ({
    ...(typeof route.year === 'number' ? { year: route.year } : {}),
    ...(accessFilter === 'free' ? { accessMode: 'PUBLIC' as const }
      : accessFilter === 'plus' ? { accessMode: 'FEATURE' as const } : {}),
  }), [accessFilter, route.year]);

  const catalog = useToeicCatalogInfinite(serverFilter);
  const openSessions = useOpenToeicSessions();
  const { refetch: refetchOpen } = openSessions;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      void refetchOpen();
    }, [refetchOpen]),
  );

  const openIds = useMemo(() => {
    const valid = openSessions.data?.items.filter((s) => !s.expiresAt || Date.parse(s.expiresAt) > Date.now()) ?? [];
    return new Set(valid.flatMap((s) => (s.catalogId ? [s.catalogId] : [])));
  }, [openSessions.data]);

  const rawItems = useMemo(
    () => catalog.data?.pages.flatMap((page) => page.items) ?? [],
    [catalog.data],
  );

  const items = useMemo(() => {
    return rawItems.filter((item) => {
      if (route.year === 'other' && item.year != null) return false;
      if (typeof route.year === 'number' && item.year !== route.year) return false;
      if (accessFilter === 'open' && !openIds.has(item.id)) return false;
      return true;
    });
  }, [accessFilter, openIds, rawItems, route.year]);

  const hasOpenInCollection = useMemo(
    () => rawItems.some((item) => {
      if (route.year === 'other' && item.year != null) return false;
      if (typeof route.year === 'number' && item.year !== route.year) return false;
      return openIds.has(item.id);
    }),
    [openIds, rawItems, route.year],
  );

  const collectionTitle = typeof route.year === 'number'
    ? t('toeic.yearGroup', { year: route.year })
    : t('toeic.otherTests');
  const tileLabel = typeof route.year === 'number' ? String(route.year) : 'ETS';
  const summaryCount = accessFilter === 'open' || route.year === 'other'
    ? items.length
    : (catalog.data?.pages[0]?.total ?? items.length);

  const onOpenTest = useCallback(
    (testId: string) => router.push(buildToeicDetailRoute({ testId })),
    [router],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: ToeicCatalogItem; index: number }) => (
      <ToeicCollectionTestRow
        item={item}
        index={index}
        inProgress={openIds.has(item.id)}
        isFirst={index === 0}
        isLast={index === items.length - 1}
        onOpen={onOpenTest}
      />
    ),
    [items.length, onOpenTest, openIds],
  );

  return (
    <Screen scroll={false} edges={['top', 'bottom']} contentWidth="catalog">
      <StudySessionHeader
        backLabel={t('settings.back')}
        title={t('toeic.catalog')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(APP_ROUTES.tabs.practice))}
      />
      <FlashList
        data={items}
        keyExtractor={keyForTest}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        refreshing={catalog.isRefetching}
        onRefresh={() => {
          void catalog.refetch();
          void openSessions.refetch();
        }}
        onEndReached={() => {
          if (catalog.hasNextPage && !catalog.isFetching) void catalog.fetchNextPage();
        }}
        ListHeaderComponent={
          <View className="gap-3 pb-3 pt-1">
            <View className="flex-row items-center gap-3 rounded-lg border border-border/70 bg-surface p-3.5">
              <View className="h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-subtle">
                <Text variant="caption" numeric className="font-bold text-primary">
                  {tileLabel}
                </Text>
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="h1" accessibilityRole="header">{collectionTitle}</Text>
                {summaryCount > 0 ? (
                  <Text variant="caption" numeric className="text-muted-foreground">
                    {t('toeic.collectionSummary', { count: summaryCount })}
                  </Text>
                ) : null}
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="items-center gap-2 pr-2"
            >
              <Chip
                label={t('toeic.all')}
                selected={accessFilter === 'all'}
                onPress={() => setAccessFilter('all')}
              />
              <Chip
                label={t('vocabularyStudy.free')}
                selected={accessFilter === 'free'}
                onPress={() => setAccessFilter('free')}
              />
              <Chip
                label={t('lessons.plus')}
                selected={accessFilter === 'plus'}
                onPress={() => setAccessFilter('plus')}
              />
              {hasOpenInCollection || accessFilter === 'open' ? (
                <Chip
                  label={t('toeic.open')}
                  selected={accessFilter === 'open'}
                  onPress={() => setAccessFilter('open')}
                />
              ) : null}
            </ScrollView>
          </View>
        }
        ListEmptyComponent={
          catalog.isPending ? (
            <ToeicCatalogSkeleton showFilters={false} />
          ) : catalog.isError ? (
            <ErrorState
              message={t(toeicErrorKey(catalog.error), { seconds: 30 })}
              onRetry={() => void catalog.refetch()}
            />
          ) : catalog.hasNextPage ? null : accessFilter !== 'all' ? (
            <EmptyState
              title={t('toeic.emptyFiltered')}
              action={
                <Button variant="outline" size="sm" onPress={() => setAccessFilter('all')}>
                  {t('toeic.resetFilter')}
                </Button>
              }
            />
          ) : (
            <EmptyState title={t('toeic.emptyCatalog')} />
          )
        }
        ListFooterComponent={
          catalog.hasNextPage ? (
            <View className="py-4">
              <Button
                size="sm"
                variant="outline"
                loading={catalog.isFetchingNextPage}
                onPress={() => void catalog.fetchNextPage()}
              >
                {t('toeic.more')}
              </Button>
            </View>
          ) : (
            <View className="h-4" />
          )
        }
      />
    </Screen>
  );
}
