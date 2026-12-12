import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { Bell, BookOpen, Gift, Tag, type LucideIcon } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { iconSize, spacing } from '@/theme';
import {
  getNotificationPage, markNotificationsRead, mergeNotificationPages, notificationDestinations,
  type Announcement, type NotificationCategory,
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
  const client = useApiClient();
  const cache = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const unread = useUnreadNotifications();
  const mutationLock = useRef(false);
  const feed = useInfiniteQuery({
    queryKey: queryKeys.notifications.feed(unreadOnly),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => getNotificationPage(client, pageParam, unreadOnly, signal),
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const { refetch: refetchFeed } = feed;
  useFocusEffect(useCallback(() => {
    if (!mutationLock.current) void refetchFeed({ cancelRefetch: false });
  }, [refetchFeed]));
  const items = useMemo(() => mergeNotificationPages(feed.data?.pages ?? []), [feed.data]);
  const allFeeds = { queryKey: ['notifications', 'feed'] };
  const mark = useMutation({
    mutationFn: async (id: string | null) => {
      await cache.cancelQueries({ queryKey: queryKeys.notifications.all() });
      await markNotificationsRead(client, id);
    },
    onSuccess: async () => {
      // Reading shrinks the unread list. Restart offset pagination from page zero.
      await Promise.all([
        cache.resetQueries(allFeeds),
        cache.invalidateQueries({ queryKey: queryKeys.notifications.unreadCount() }),
      ]);
    },
  });

  async function markRead(id: string | null, open?: Announcement) {
    if (mutationLock.current) return;
    mutationLock.current = true;
    try {
      await mark.mutateAsync(id);
      if (open) router.navigate(notificationDestinations[open.category] ?? notificationDestinations.SYSTEM);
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

  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' });
  const canReadAll = (unread.data?.unreadCount ?? 0) > 0 || items.some(item => !item.read);
  return <Screen scroll={false} edges={['top']} contentWidth="reading">
    <View className="gap-3 pb-3">
      <ScreenHeader title={t('notifications.title')} />
      <SegmentedControl value={unreadOnly ? 'unread' : 'all'} onValueChange={value => setUnreadOnly(value === 'unread')}
        accessibilityLabel={t('notifications.filter')}
        options={[{ value: 'all', label: t('notifications.all') }, { value: 'unread', label: t('notifications.unread') }]} />
      {canReadAll ? <Button variant="outline" size="sm" className="self-start" disabled={mark.isPending}
        loading={mark.isPending && mark.variables === null} onPress={() => void markRead(null)}>
        {t('notifications.markAllRead')}
      </Button> : null}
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
      refreshing={feed.isRefetching && !mark.isPending}
      onRefresh={() => { if (!mutationLock.current) void feed.refetch(); }}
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
      renderItem={({ item, index }) => (
        <View className={cn('gap-2 border-x border-b border-border bg-surface px-3.5 py-3',
          index === 0 && 'rounded-t-lg border-t', index === items.length - 1 && 'rounded-b-lg', !item.read && 'bg-primary-subtle')}>
          <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <View className="flex-row items-center gap-1.5">
              <Icon icon={categoryIcons[item.category] ?? Bell} size={iconSize.inline}
                tone={item.category === 'REWARD' ? 'accent' : 'primary'} />
              <Text variant="caption" className="font-semibold">{t(`notifications.categories.${item.category}`, {
                defaultValue: t('notifications.categories.SYSTEM'),
              })}</Text>
            </View>
            <Text variant="caption">{t(item.read ? 'notifications.read' : 'notifications.unread')}</Text>
          </View>
          <Text accessibilityRole="header" variant="h3">{item.title}</Text>
          <Text>{item.body}</Text>
          {item.publishedAt ? <Text variant="caption">{date.format(new Date(item.publishedAt))}</Text> : null}
          <View className="flex-row flex-wrap gap-2">
            <Button size="sm" variant="ghost" disabled={mark.isPending} onPress={() => openItem(item)}>
              {t(`notifications.open.${item.category}`, { defaultValue: t('notifications.open.SYSTEM') })}
            </Button>
            {!item.read ? <Button size="sm" variant="outline" disabled={mark.isPending}
              loading={mark.isPending && mark.variables === item.id} onPress={() => void markRead(item.id)}>
              {t('notifications.markRead')}
            </Button> : null}
          </View>
        </View>
      )}
    />
  </Screen>;
}
