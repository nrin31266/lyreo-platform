import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronRight, Plus } from 'lucide-react-native';
import { useMemo } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { APP_ROUTES, buildTutorConversationRoute } from '@/navigation/routes';
import { spacing } from '@/theme';
import { listTutorConversations } from './tutor-api';

export function TutorHistoryScreen() {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const router = useRouter();
  const feed = useInfiniteQuery({
    queryKey: queryKeys.chat.conversations(),
    queryFn: ({ pageParam, signal }) => listTutorConversations(client, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (page) => page.hasMore ? page.page + 1 : undefined,
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages ?? []).flatMap(page => page.items).filter(item => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  }, [feed.data?.pages]);
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' }), [i18n.resolvedLanguage]);

  return <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
    <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.tabs.home} />
    <ScreenHeader title={t('chat.history')} />
    <Button className="self-start" leftIcon={<Icon icon={Plus} tone="primaryForeground" accessible={false} />}
      onPress={() => router.push(buildTutorConversationRoute('new'))}>{t('chat.newConversation')}</Button>
    {feed.isError && !feed.isFetchNextPageError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}
    <FlatList
      data={items}
      keyExtractor={(item) => item.id}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
      refreshing={feed.isRefetching}
      onRefresh={() => void feed.refetch()}
      ListEmptyComponent={feed.isPending ? <Skeleton className="h-24 w-full" /> : feed.isError ? null :
        <EmptyState title={t('chat.noConversations')} message={t('chat.noConversationsHelp')} />}
      ListFooterComponent={feed.isFetchNextPageError ? <ErrorState onRetry={() => void feed.fetchNextPage()} />
        : feed.hasNextPage ? <Button variant="outline" loading={feed.isFetchingNextPage}
          onPress={() => void feed.fetchNextPage({ cancelRefetch: false })}>{t('chat.loadMore')}</Button> : null}
      renderItem={({ item }) => {
        const metadata = t('chat.conversationPreview', { messages: item.messageCount, date: date.format(new Date(item.updatedAt)) });
        const preview = item.lastMessagePreview?.replace(/\s+/g, ' ').trim();
        return <Pressable accessibilityRole="button" className="min-h-12 flex-row items-center gap-3 border-b border-border py-3 active:opacity-70"
          onPress={() => router.push(buildTutorConversationRoute(item.id))}>
          <View className="min-w-0 flex-1 gap-1">
            <Text numberOfLines={2} className="font-semibold">{item.title}</Text>
            {preview ? <Text numberOfLines={2} className="text-sm text-muted-foreground">{preview}</Text> : null}
            <Text numeric variant="caption">{metadata}</Text>
          </View>
          <Icon icon={ChevronRight} tone="muted" accessible={false} />
        </Pressable>;
      }}
    />
  </Screen>;
}
