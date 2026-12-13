import { type InfiniteData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bell, BookOpen, CheckCheck, Gift, Tag, type LucideIcon } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { iconSize, spacing } from '@/theme';
import {
  getNotificationPage, markNotificationsRead, mergeNotificationPages, notificationDestinations,
  type Announcement, type NotificationCategory, type NotificationPage,
} from './notification-api';
import { useUnreadNotifications } from './use-unread-notifications';

const categoryIcons: Record<NotificationCategory, LucideIcon> = {
  SYSTEM: Bell,
  STUDY_REMINDER: BookOpen,
  REWARD: Gift,
  PROMO: Tag,
};

export function NotificationsScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const client = useApiClient();
  const cache = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const unread = useUnreadNotifications();
  const mutationLock = useRef(false);
  const visit = useRef(0);
  const feed = useInfiniteQuery({
    queryKey: queryKeys.notifications.feed(unreadOnly),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getNotificationPage(client, pageParam, unreadOnly, signal),
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const { refetch: refetchFeed } = feed;
  useFocusEffect(useCallback(() => {
    if (!mutationLock.current) void refetchFeed({ cancelRefetch: false });
    return () => { visit.current += 1; };
  }, [refetchFeed]));
  const items = useMemo(() => mergeNotificationPages(feed.data?.pages ?? []), [feed.data]);
  const badgeQuery = () => cache.getQueryCache().find({ queryKey: queryKeys.notifications.unreadCount() });
  const mark = useMutation({
    onMutate: badgeQuery,
    mutationFn: (id: string | null) => markNotificationsRead(client, id),
    onSuccess: async (_, id, badge) => {
      // A session purge removes the query instance. Never patch the next learner's inbox.
      if (!badge || badge !== badgeQuery()) return;
      // The all feed keeps its offset and scroll position. Only unread offsets shrink.
      // Cancel at completion: the learner may have switched filters during the POST.
      await cache.cancelQueries({ queryKey: queryKeys.notifications.all() });
      if (badge !== badgeQuery()) return;
      const affected = (item: Announcement) => id === null || item.id === id;
      cache.setQueryData<InfiniteData<NotificationPage>>(queryKeys.notifications.feed(false), data => data && ({
        ...data,
        pages: data.pages.map(page => ({
          ...page,
          items: page.items.map(item => affected(item) && !item.read ? { ...item, read: true } : item),
        })),
      }));
      cache.setQueryData<InfiniteData<NotificationPage>>(queryKeys.notifications.feed(true), data => {
        const first = data?.pages[0];
        if (!first) return data;
        return {
          pages: [{ ...first, items: first.items.filter(item => !affected(item)), hasMore: id !== null && first.hasMore }],
          pageParams: [0],
        };
      });
      cache.setQueryData<{ unreadCount: number }>(queryKeys.notifications.unreadCount(), data => data && ({
        unreadCount: id === null ? 0 : Math.max(0, data.unreadCount - 1),
      }));
      // Reconcile the filtered first page and badge in the background. Mark the all feed
      // stale for its next focus instead of refetching every loaded page after each read.
      void cache.invalidateQueries({ queryKey: queryKeys.notifications.feed(true) });
      void cache.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount() });
      const allKey = queryKeys.notifications.feed(false);
      void cache.invalidateQueries({ queryKey: allKey, refetchType: cache.getQueryData(allKey) ? 'none' : 'active' });
    },
  });

  async function markRead(id: string | null, open?: Announcement) {
    if (mutationLock.current) return;
    mutationLock.current = true;
    const origin = visit.current;
    try {
      await mark.mutateAsync(id);
      if (open && visit.current === origin) router.navigate(notificationDestinations[open.category] ?? notificationDestinations.SYSTEM);
    } catch {
      // Keep the item visible so the learner can retry.
    } finally {
      mutationLock.current = false;
    }
  }

  function openItem(item: Announcement) {
    if (item.read) router.navigate(notificationDestinations[item.category] ?? notificationDestinations.SYSTEM);
    else void markRead(item.id, item);
  }

  function loadMore() {
    if (feed.hasNextPage && !feed.isFetching && !mutationLock.current) {
      void feed.fetchNextPage({ cancelRefetch: false });
    }
  }

  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium', timeStyle: 'short',
  }), [i18n.resolvedLanguage]);
  const canReadAll = (unread.data?.unreadCount ?? 0) > 0 || items.some(item => !item.read);
  return <Screen scroll={false} edges={['top']} contentWidth="reading">
    <View className="gap-2">
      <ScreenHeader title={t('notifications.title')} action={canReadAll ? (
        <Button variant="ghost" size="sm" disabled={mark.isPending} className="min-w-11 px-2"
          leftIcon={<Icon icon={CheckCheck} size="inline" tone="primary" />}
          labelClassName="text-primary" accessibilityLabel={t('notifications.markAllRead')}
          loading={mark.isPending && mark.variables === null} onPress={() => void markRead(null)}>
          {width >= 360 && fontScale <= 1.15 ? t('notifications.readAllShort') : null}
        </Button>
      ) : null} />
      <UnderlineTabs value={unreadOnly ? 'unread' : 'all'} onValueChange={value => {
        if (unreadOnly !== (value === 'unread')) visit.current += 1;
        setUnreadOnly(value === 'unread');
      }}
        accessibilityLabel={t('notifications.filter')}
        options={[{ value: 'all', label: t('notifications.all') }, { value: 'unread', label: t('notifications.unread') }]} />
      {mark.isError ? <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">
        {t('notifications.markFailed')}
      </Text> : null}
    </View>
    <FlatList
      key={String(unreadOnly)}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
      data={items}
      keyExtractor={item => item.id}
      refreshing={refreshing}
      onRefresh={() => {
        if (mutationLock.current || refreshing) return;
        setRefreshing(true);
        void feed.refetch().finally(() => setRefreshing(false));
      }}
      onEndReached={() => { if (!feed.isFetchNextPageError) loadMore(); }}
      onEndReachedThreshold={0.4}
      ListEmptyComponent={feed.isPending ? (
        <View className="gap-3 rounded-lg border border-border bg-surface p-4">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
        </View>
      ) : feed.isError ? <ErrorState onRetry={() => void feed.refetch()} />
        : <EmptyState title={t(unreadOnly ? 'notifications.noUnread' : 'notifications.empty')}
          message={t(unreadOnly ? 'notifications.noUnreadHelp' : 'notifications.emptyHelp')} />}
      ListFooterComponent={items.length ? <View className="gap-2 pt-3">
        {feed.isError && !feed.isFetchNextPageError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}
        {feed.isFetchNextPageError ? <Text className="text-center text-xs text-destructive">{t('notifications.loadMoreFailed')}</Text> : null}
        {feed.hasNextPage ? <Button variant="outline" disabled={feed.isFetching || mark.isPending}
          loading={feed.isFetchingNextPage} onPress={loadMore}>{t('notifications.loadMore')}</Button> : null}
      </View> : null}
      renderItem={({ item }) => (
        <View className={cn('gap-1.5 border-b border-border px-3 py-3', !item.read && 'bg-primary-subtle')}>
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <View className="flex-row items-center gap-1.5">
              <Icon icon={categoryIcons[item.category] ?? Bell} size={iconSize.inline}
                tone={item.category === 'REWARD' ? 'accent' : 'primary'} />
              <Text variant="caption" className="font-semibold">{t(`notifications.categories.${item.category}`, {
                defaultValue: t('notifications.categories.SYSTEM'),
              })}</Text>
            </View>
            {item.publishedAt ? <Text variant="caption" numeric>{date.format(new Date(item.publishedAt))}</Text> : null}
          </View>
          <View className="flex-row flex-wrap items-center gap-2">
            <Text accessibilityRole="header" className={cn('min-w-[120px] flex-1', item.read ? 'font-medium' : 'font-bold')}>
              {item.title}
            </Text>
            <Text variant="caption" className={cn(!item.read && 'font-semibold text-primary')}>{t(item.read ? 'notifications.read' : 'notifications.unread')}</Text>
          </View>
          <Text className="text-sm text-muted-foreground">{item.body}</Text>
          <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <Button size="sm" variant="ghost" className="px-1" labelClassName="text-primary" disabled={mark.isPending} onPress={() => openItem(item)}>
              {t(`notifications.open.${item.category}`, { defaultValue: t('notifications.open.SYSTEM') })}
            </Button>
            {!item.read ? <Button size="sm" variant="ghost" className="px-1" labelClassName="text-muted-foreground" disabled={mark.isPending}
              loading={mark.isPending && mark.variables === item.id} onPress={() => void markRead(item.id)}>
              {t('notifications.markRead')}
            </Button> : null}
          </View>
        </View>
      )}
    />
  </Screen>;
}
