import { onlineManager, type InfiniteData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { Bell, BookOpen, CheckCheck, ChevronRight, Gift, MailOpen, Tag, type LucideIcon } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { useQueryOnline } from '@/api/use-query-online';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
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
import { INBOX_FRESH_MS, useUnreadNotifications } from './use-unread-notifications';

const categoryIcons: Record<NotificationCategory, LucideIcon> = {
  SYSTEM: Bell,
  STUDY_REMINDER: BookOpen,
  REWARD: Gift,
  PROMO: Tag,
};

export function NotificationsScreen() {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const online = useQueryOnline();
  const focused = useIsFocused();
  const router = useRouter();
  const { width, fontScale } = useWindowDimensions();
  const client = useApiClient();
  const cache = useQueryClient();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const unread = useUnreadNotifications();
  const mutationLock = useRef(false);
  const visit = useRef(0);
  const badgeQuery = () => cache.getQueryCache().find({ queryKey: queryKeys.notifications.unreadCount() });
  const feed = useInfiniteQuery({
    // Do not replay every loaded page on a quick tab switch or while hidden.
    subscribed: focused,
    staleTime: INBOX_FRESH_MS,
    queryKey: queryKeys.notifications.feed(unreadOnly),
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const source = badgeQuery();
      const revision = source?.state.dataUpdateCount;
      const page = await getNotificationPage(client, pageParam, unreadOnly, signal);
      // The first page already carries the audience-wide count. A pull-to-refresh must
      // update the tab and Home too, without overwriting a newer read or another session.
      if (pageParam === 0 && !signal.aborted && !mutationLock.current && source && source === badgeQuery()
        && source.state.dataUpdateCount === revision && typeof page.unreadCount === 'number'
        && Number.isSafeInteger(page.unreadCount) && page.unreadCount >= 0) {
        cache.setQueryData(queryKeys.notifications.unreadCount(), { unreadCount: page.unreadCount });
      }
      return page;
    },
    getNextPageParam: page => page.hasMore ? page.page + 1 : undefined,
  });
  const { refetch: refetchFeed } = feed;
  useFocusEffect(useCallback(() => () => { visit.current += 1; }, []));
  const items = useMemo(() => mergeNotificationPages(feed.data?.pages ?? []), [feed.data]);
  const mark = useMutation({
    onMutate: badgeQuery,
    networkMode: 'always',
    mutationFn: async (id: string | null) => {
      if (!onlineManager.isOnline()) throw new Error('Inbox offline');
      return markNotificationsRead(client, id);
    },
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
    if (mutationLock.current || !onlineManager.isOnline()) return;
    const source = badgeQuery();
    mutationLock.current = true;
    const origin = visit.current;
    try {
      await mark.mutateAsync(id);
      if (open && visit.current === origin && source && source === badgeQuery()) {
        router.navigate(notificationDestinations[open.category] ?? notificationDestinations.SYSTEM);
      }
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
    if (online && feed.hasNextPage && !feed.isFetching && !mutationLock.current) {
      void feed.fetchNextPage({ cancelRefetch: false });
    }
  }

  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium', timeStyle: 'short',
  }), [i18n.resolvedLanguage]);
  const count = unread.data?.unreadCount;
  const canReadAll = (count ?? 0) > 0 || items.some(item => !item.read);
  const retryFeed = () => void refetchFeed({ cancelRefetch: false });
  return <Screen scroll={false} edges={['top']} contentWidth="reading">
    <View className="gap-2">
      <ScreenHeader title={t('notifications.title')}
        description={count ? t('notifications.remaining', { count }) : undefined}
        action={canReadAll ? (
        <Button variant="ghost" size="sm" disabled={mark.isPending || !online} className="min-h-11 min-w-11 px-2"
          leftIcon={<Icon icon={CheckCheck} size="inline" tone="primary" />}
          labelClassName="text-primary" accessibilityLabel={t('notifications.markAllRead')}
          loading={mark.isPending && mark.variables === null} onPress={() => void markRead(null)}>
          {width >= 360 && fontScale <= 1.15 ? t('notifications.readAllShort') : null}
        </Button>
      ) : null} />
      <UnderlineTabs value={unreadOnly ? 'unread' : 'all'} onValueChange={value => {
        if (unreadOnly !== (value === 'unread')) {
          visit.current += 1;
          if (mark.isError) mark.reset();
        }
        setUnreadOnly(value === 'unread');
      }}
        accessibilityLabel={t('notifications.filter')}
        options={[{ value: 'all', label: t('notifications.all') }, { value: 'unread', label: t('notifications.unread') }]} />
      {!online ? <AlertBanner tone="warning" message={t('notifications.offline')} />
        : mark.isError ? <AlertBanner tone="error" message={t('notifications.markFailed')} />
          : feed.isRefetchError && items.length ? <AlertBanner tone="warning" message={t('notifications.refreshFailed')}
              actionLabel={t('common:actions.retry')} onAction={retryFeed} /> : null}
    </View>
    <FlatList
      key={String(unreadOnly)}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
      data={items}
      keyExtractor={item => item.id}
      refreshing={refreshing}
      onRefresh={() => {
        if (!online || mutationLock.current || refreshing) return;
        setRefreshing(true);
        void refetchFeed({ cancelRefetch: false }).finally(() => setRefreshing(false));
      }}
      onEndReached={() => { if (!feed.isFetchNextPageError) loadMore(); }}
      onEndReachedThreshold={0.4}
      ListEmptyComponent={!online ? null : feed.isPending ? (
        <View className="gap-3 rounded-lg border border-border bg-surface p-4">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
        </View>
      ) : feed.isError ? <ErrorState onRetry={retryFeed} />
        : <EmptyState title={t(unreadOnly ? 'notifications.noUnread' : 'notifications.empty')}
          message={t(unreadOnly ? 'notifications.noUnreadHelp' : 'notifications.emptyHelp')} />}
      ListFooterComponent={online && items.length ? <View className="gap-2 pt-3">
        {feed.isFetchNextPageError ? <Text className="text-center text-xs text-destructive">{t('notifications.loadMoreFailed')}</Text> : null}
        {feed.hasNextPage ? <Button variant="outline" disabled={feed.isFetching || mark.isPending}
          loading={feed.isFetchingNextPage} onPress={loadMore}>{t('notifications.loadMore')}</Button> : null}
      </View> : null}
      renderItem={({ item }) => {
        const category = t(`notifications.categories.${item.category}`, { defaultValue: t('notifications.categories.SYSTEM') });
        const action = t(`notifications.open.${item.category}`, { defaultValue: t('notifications.open.SYSTEM') });
        const status = t(item.read ? 'notifications.read' : 'notifications.unread');
        const time = item.publishedAt && Number.isFinite(Date.parse(item.publishedAt))
          ? date.format(new Date(item.publishedAt)) : null;
        return <View className="flex-row items-start gap-1 border-b border-border">
          <AnimatedPressable accessibilityRole="button" accessibilityLabel={action}
            accessibilityValue={{ text: [item.title, item.body, category, time, status].filter(Boolean).join('. ') }}
            disabled={mark.isPending || (!item.read && !online)}
            className="min-w-0 flex-1 gap-1.5 py-3" onPress={() => openItem(item)}>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <Icon icon={categoryIcons[item.category] ?? Bell} size={iconSize.inline}
                tone={item.category === 'REWARD' ? 'accent' : item.read ? 'muted' : 'primary'} />
              <Text variant="caption" className={cn('font-medium', !item.read && 'text-primary')}>{category}</Text>
              {time ? <Text variant="caption" numeric>{time}</Text> : null}
            </View>
            <View className="flex-row items-center gap-2">
              {!item.read ? <View className="h-2 w-2 rounded-full bg-primary" /> : null}
              <Text className={cn('min-w-0 flex-1', item.read ? 'font-medium' : 'font-bold')}>{item.title}</Text>
            </View>
            <Text className="text-sm leading-5 text-muted-foreground">{item.body}</Text>
            <View className="flex-row items-center gap-1">
              <Text variant="caption" className="shrink font-semibold text-primary">{action}</Text>
              <Icon icon={ChevronRight} tone="primary" size="inline" />
            </View>
          </AnimatedPressable>
          <View className="items-center gap-0.5 pt-2">
            {item.read ? <View className="h-11 min-w-11 items-center justify-center">
              <Icon icon={CheckCheck} size="inline" tone="muted" />
            </View> : <Button size="sm" variant="ghost" className="min-h-11 min-w-11 px-2"
              disabled={mark.isPending || !online} accessibilityLabel={t('notifications.markRead')}
              accessibilityHint={item.title} loading={mark.isPending && mark.variables === item.id}
              leftIcon={<Icon icon={MailOpen} tone="primary" />}
              onPress={() => void markRead(item.id)}>{null}</Button>}
            <Text variant="caption" className={cn(!item.read && 'font-semibold text-primary')}>{status}</Text>
          </View>
        </View>;
      }}
    />
  </Screen>;
}
