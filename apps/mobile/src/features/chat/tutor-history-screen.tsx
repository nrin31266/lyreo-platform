import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { FlatList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ListItem } from '@/components/ui/list-item';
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
  const items = [...new Map(feed.data?.pages.flatMap((page) => page.items).map((item) => [item.id, item])).values()];
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium' });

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
      contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1, gap: spacing.control }}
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
        return <View className="overflow-hidden rounded-lg border border-border bg-surface">
          <ListItem title={item.title} subtitle={preview ? `${preview}\n${metadata}` : metadata}
            showChevron onPress={() => router.push(buildTutorConversationRoute(item.id))} />
        </View>;
      }}
    />
  </Screen>;
}
