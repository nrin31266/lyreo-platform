import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, BookOpen, Gift, Tag, type LucideIcon } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { useCoreResource } from '@/api/use-core-resource';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { iconSize, spacing } from '@/theme';

type Announcement = {
  id: string;
  title: string;
  body: string;
  category: 'SYSTEM' | 'STUDY_REMINDER' | 'REWARD' | 'PROMO';
  publishedAt: string | null;
  read?: boolean;
  readAt?: string | null;
};

type NotificationFeedResponse = {
  items: Announcement[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
  unreadCount: number;
};

const categoryIcons: Record<Announcement['category'], LucideIcon> = {
  SYSTEM: Bell,
  STUDY_REMINDER: BookOpen,
  REWARD: Gift,
  PROMO: Tag,
};

export function NotificationsScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const { resource, reload } = useCoreResource<NotificationFeedResponse | Announcement[]>('/api/v1/notifications');
  const [extraItems, setExtraItems] = useState<Announcement[]>([]);
  const [nextPage, setNextPage] = useState(1);
  const [extraHasMore, setExtraHasMore] = useState<boolean | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const generationRef = useRef(0);
  const loadMoreControllerRef = useRef<AbortController | null>(null);

  const [manualRefreshing, setManualRefreshing] = useState(false);

  const cancelInFlightLoadMore = useCallback(() => {
    generationRef.current += 1;
    if (loadMoreControllerRef.current) {
      loadMoreControllerRef.current.abort();
      loadMoreControllerRef.current = null;
    }
    setLoadingMore(false);
  }, []);

  useEffect(() => () => {
    cancelInFlightLoadMore();
  }, [cancelInFlightLoadMore]);

  const firstPage = useMemo(() => (
    resource.status === 'ready'
      ? (Array.isArray(resource.data)
        ? { items: resource.data, size: 20, hasMore: false }
        : { items: resource.data.items ?? [], size: resource.data.size ?? 20, hasMore: Boolean(resource.data.hasMore) })
      : { items: [] as Announcement[], size: 20, hasMore: false }
  ), [resource]);

  useEffect(() => {
    cancelInFlightLoadMore();
    setExtraItems([]);
    setNextPage(1);
    setExtraHasMore(null);
    setLoadMoreError(false);
  }, [cancelInFlightLoadMore, resource]);

  const items = useMemo(() => {
    const merged: Announcement[] = [];
    const seen = new Set<string>();
    for (const entry of [...firstPage.items, ...extraItems]) {
      if (!seen.has(entry.id)) {
        seen.add(entry.id);
        merged.push(entry);
      }
    }
    return merged;
  }, [firstPage.items, extraItems]);

  const hasMore = extraHasMore ?? firstPage.hasMore;
  const pageSize = firstPage.size > 0 ? firstPage.size : 20;

  const handleRefresh = useCallback(() => {
    setManualRefreshing(true);
    cancelInFlightLoadMore();
    setExtraItems([]);
    setNextPage(1);
    setExtraHasMore(null);
    setLoadMoreError(false);
    reload();
  }, [cancelInFlightLoadMore, reload]);

  useEffect(() => {
    if (resource.status !== 'loading') {
      setManualRefreshing(false);
    }
  }, [resource.status]);

  const loadMore = useCallback(async () => {
    if (resource.status !== 'ready' || !hasMore || loadingMore) {
      return;
    }
    const generation = generationRef.current;
    const controller = new AbortController();
    loadMoreControllerRef.current = controller;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const response = await client.request<NotificationFeedResponse | Announcement[]>(
        `/api/v1/notifications?page=${nextPage}&size=${pageSize}`,
        { signal: controller.signal },
      );
      if (generationRef.current !== generation || controller.signal.aborted) {
        return;
      }
      const pageItems = Array.isArray(response) ? response : (response.items ?? []);
      const moreAvailable = Array.isArray(response) ? false : Boolean(response.hasMore);
      setExtraItems((prev) => [...prev, ...pageItems]);
      setNextPage((prev) => prev + 1);
      setExtraHasMore(moreAvailable);
    } catch {
      if (generationRef.current !== generation || controller.signal.aborted) {
        return;
      }
      setLoadMoreError(true);
    } finally {
      if (loadMoreControllerRef.current === controller) {
        loadMoreControllerRef.current = null;
      }
      if (generationRef.current === generation && !controller.signal.aborted) {
        setLoadingMore(false);
      }
    }
  }, [client, hasMore, loadingMore, nextPage, pageSize, resource.status]);

  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' });
  return <Screen scroll={false} edges={['top']} contentWidth="reading">
    <FlatList
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
      data={items}
      keyExtractor={(item) => item.id}
      refreshing={manualRefreshing}
      onRefresh={handleRefresh}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={<View className="gap-3 pb-3">
        <ScreenHeader title={t('notifications.title')} />
      </View>}
      ListEmptyComponent={resource.status === 'loading' ? (
        <View className="overflow-hidden rounded-lg border border-border/60 bg-surface" accessibilityLabel={t('notifications.title')} accessibilityRole="progressbar">
          {[0, 1, 2, 3].map((idx) => (
            <View key={idx} className={cn('gap-2 px-3.5 py-3', idx < 3 && 'border-b border-border/40')}>
              <Skeleton className="h-3 w-1/3 rounded-sm" />
              <Skeleton className="h-4 w-3/4 rounded-sm" />
              <Skeleton className="h-3 w-full rounded-sm" />
            </View>
          ))}
        </View>
      ) : resource.status === 'error' ? <ErrorState onRetry={handleRefresh} />
        : <EmptyState title={t('notifications.empty')} message={t('notifications.emptyHelp')} />}
      ListFooterComponent={hasMore ? <View className="gap-2 pt-3">
        {loadMoreError ? (
          <Text className="text-center text-xs text-destructive">{t('notifications.loadMoreFailed')}</Text>
        ) : null}
        <Button
          variant="outline"
          disabled={loadingMore}
          onPress={() => void loadMore()}
        >
          {loadingMore ? t('notifications.loadingMore') : t('notifications.loadMore')}
        </Button>
      </View> : null}
      renderItem={({ item, index }) => {
        const isFirst = index === 0;
        const isLast = index === items.length - 1;
        return (
          <View
            className={cn(
              'gap-1.5 border-x bg-surface px-3.5 py-3',
              isFirst && 'rounded-t-lg border-t',
              isLast && 'rounded-b-lg border-b',
              !isLast && 'border-b border-border/40',
              item.read === false ? 'border-border' : 'border-border/60',
            )}
          >
            <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <View className="flex-row items-center gap-1.5">
                <Icon
                  icon={categoryIcons[item.category] ?? Bell}
                  size={iconSize.inline}
                  tone={item.category === 'REWARD' ? 'accent' : item.read === false ? 'foreground' : 'muted'}
                />
                <Text
                  variant="caption"
                  className={item.read === false ? 'font-bold text-foreground' : 'font-medium text-muted-foreground'}
                >
                  {t(`notifications.categories.${item.category}`)}
                </Text>
              </View>
              {item.publishedAt && <Text className="text-xs text-muted-foreground">{date.format(new Date(item.publishedAt))}</Text>}
            </View>
            <Text accessibilityRole="header" variant="h3">{item.title}</Text>
            <Text className="text-muted-foreground">{item.body}</Text>
          </View>
        );
      }}
    />
  </Screen>;
}
