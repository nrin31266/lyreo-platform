import { onlineManager, type InfiniteData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useIsFocused, useRouter } from 'expo-router';
import { Bell, BookOpenText, CheckCheck, Gift, MailOpen, Tag, type LucideIcon } from 'lucide-react-native';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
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
  STUDY_REMINDER: BookOpenText,
  REWARD: Gift,
  PROMO: Tag,
};

type NotificationRowProps = {
  item: Announcement;
  category: string;
  action: string;
  status: string;
  time: string | null;
  disabledOpen: boolean;
  disabledRead: boolean;
  markingThis: boolean;
  markReadLabel: string;
  onOpen: (item: Announcement) => void;
  onMarkRead: (id: string) => void;
};

const NotificationRow = memo(function NotificationRow({
  item,
  category,
  action,
  status,
  time,
  disabledOpen,
  disabledRead,
  markingThis,
  markReadLabel,
  onOpen,
  onMarkRead,
}: NotificationRowProps) {
  const icon = categoryIcons[item.category] ?? Bell;
  const badgeBg = item.category === 'REWARD'
    ? 'bg-accent-subtle'
    : item.read
      ? 'bg-muted'
      : 'bg-primary-subtle';
  const iconTone = item.category === 'REWARD' ? 'accent' : item.read ? 'muted' : 'primary';

  return (
    <View
      className={cn(
        'flex-row items-center gap-3 rounded-2xl border px-3.5 py-3',
        item.read ? 'border-border/70 bg-surface' : 'border-primary/25 bg-primary-subtle/25',
      )}
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={action}
        accessibilityValue={{ text: [item.title, item.body, category, time, status].filter(Boolean).join('. ') }}
        disabled={disabledOpen}
        className="min-w-0 flex-1 flex-row items-start gap-3 active:opacity-80"
        onPress={() => onOpen(item)}
      >
        <View className={cn('mt-0.5 h-9 w-9 shrink-0 items-center justify-center rounded-xl', badgeBg)}>
          <Icon icon={icon} size={iconSize.inline} tone={iconTone} />
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text className={item.read ? 'font-medium text-foreground' : 'font-semibold text-foreground'}>
            {item.title}
          </Text>
          {item.body ? (
            <Text className="text-sm leading-5 text-muted-foreground">
              {item.body}
            </Text>
          ) : null}
          <Text variant="caption" className="text-muted-foreground" numberOfLines={1}>
            {[category, time].filter(Boolean).join(' · ')}
          </Text>
        </View>
      </AnimatedPressable>

      {!item.read ? (
        <Button
          size="sm"
          variant="ghost"
          className="h-11 w-11 shrink-0 rounded-full px-0"
          disabled={disabledRead}
          accessibilityLabel={markReadLabel}
          accessibilityHint={item.title}
          loading={markingThis}
          leftIcon={<Icon icon={MailOpen} tone="primary" size="inline" />}
          onPress={() => onMarkRead(item.id)}
        >
          {null}
        </Button>
      ) : null}
    </View>
  );
});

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

  const { mutateAsync } = mark;
  const markRead = useCallback(async (id: string | null, open?: Announcement) => {
    if (mutationLock.current || !onlineManager.isOnline()) return;
    const source = badgeQuery();
    mutationLock.current = true;
    const origin = visit.current;
    try {
      await mutateAsync(id);
      if (open && visit.current === origin && source && source === badgeQuery()) {
        router.navigate(notificationDestinations[open.category] ?? notificationDestinations.SYSTEM);
      }
    } catch {
      // Keep the item visible so the learner can retry.
    } finally {
      mutationLock.current = false;
    }
  }, [cache, mutateAsync, router]);

  const openItem = useCallback((item: Announcement) => {
    if (item.read) router.navigate(notificationDestinations[item.category] ?? notificationDestinations.SYSTEM);
    else void markRead(item.id, item);
  }, [markRead, router]);

  const handleMarkRead = useCallback((id: string) => {
    void markRead(id);
  }, [markRead]);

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
  const tabOptions = useMemo(() => [
    { value: 'all' as const, label: t('notifications.all') },
    { value: 'unread' as const, label: t('notifications.unread') },
  ], [t]);
  const listContentStyle = useMemo(
    () => ({ paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm, flexGrow: 1 }),
    [],
  );
  const markPending = mark.isPending;
  const markVariable = mark.variables;
  const renderNotification = useCallback(({ item }: { item: Announcement }) => {
    const category = t(`notifications.categories.${item.category}`, { defaultValue: t('notifications.categories.SYSTEM') });
    const action = t(`notifications.open.${item.category}`, { defaultValue: t('notifications.open.SYSTEM') });
    const status = t(item.read ? 'notifications.read' : 'notifications.unread');
    const time = item.publishedAt && Number.isFinite(Date.parse(item.publishedAt))
      ? date.format(new Date(item.publishedAt)) : null;
    return (
      <NotificationRow
        item={item}
        category={category}
        action={action}
        status={status}
        time={time}
        disabledOpen={markPending || (!item.read && !online)}
        disabledRead={markPending || !online}
        markingThis={markPending && markVariable === item.id}
        markReadLabel={t('notifications.markRead')}
        onOpen={openItem}
        onMarkRead={handleMarkRead}
      />
    );
  }, [date, handleMarkRead, markPending, markVariable, online, openItem, t]);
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
        options={tabOptions} />
      {!online ? <AlertBanner tone="warning" message={t('notifications.offline')} />
        : mark.isError ? <AlertBanner tone="error" message={t('notifications.markFailed')} />
          : feed.isRefetchError && items.length ? <AlertBanner tone="warning" message={t('notifications.refreshFailed')}
              actionLabel={t('common:actions.retry')} onAction={retryFeed} /> : null}
    </View>
    <FlatList
      showsVerticalScrollIndicator={false}
      contentContainerStyle={listContentStyle}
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
        <View className="gap-3 rounded-2xl border border-border/70 bg-surface p-4">
          <Skeleton className="h-3 w-1/3" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-3 w-full" />
        </View>
      ) : feed.isError ? <ErrorState onRetry={retryFeed} />
        : <EmptyState title={t(unreadOnly ? 'notifications.noUnread' : 'notifications.empty')}
          message={t(unreadOnly ? 'notifications.noUnreadHelp' : 'notifications.emptyHelp')} />}
      ListFooterComponent={online && items.length ? <View className="gap-2 pt-2">
        {feed.isFetchNextPageError ? <Text className="text-center text-xs text-destructive">{t('notifications.loadMoreFailed')}</Text> : null}
        {feed.hasNextPage ? <Button variant="outline" disabled={feed.isFetching || mark.isPending}
          loading={feed.isFetchingNextPage} onPress={loadMore}>{t('notifications.loadMore')}</Button> : null}
      </View> : null}
      renderItem={renderNotification}
    />
  </Screen>;
}
