import { useInfiniteQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronRight, Plus } from 'lucide-react-native';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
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
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { APP_ROUTES, buildTutorConversationRoute } from '@/navigation/routes';
import { spacing } from '@/theme';
import { listTutorConversations, type TutorConversation } from './tutor-api';

const historyContentStyle = { paddingBottom: spacing.lg, flexGrow: 1 } as const;

export function TutorHistoryContent({
  onSelectConversation,
}: {
  onSelectConversation: (conversationId: string) => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const [search, setSearch] = useState('');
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
  const time = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, { timeStyle: 'short' }), [i18n.resolvedLanguage]);
  const term = search.trim().toLocaleLowerCase();
  // The API is paginated, not searchable. Filter only loaded previews and keep Load More available.
  const matches = useMemo(() => term ? items.filter(item =>
    [item.title, item.lastMessagePreview].some(field => field?.toLocaleLowerCase().includes(term))) : items, [items, term]);
  const { todayStr, yesterdayStr } = useMemo(() => {
    const now = new Date();
    const prev = new Date(now);
    prev.setDate(now.getDate() - 1);
    return { todayStr: now.toDateString(), yesterdayStr: prev.toDateString() };
  }, []);

  const renderItem = useCallback(({ item, index }: { item: TutorConversation; index: number }) => {
    const updated = new Date(item.updatedAt);
    const day = updated.toDateString();
    const firstInDay = index === 0 || day !== new Date(matches[index - 1].updatedAt).toDateString();
    const label = day === todayStr ? t('chat.today') : day === yesterdayStr
      ? t('chat.yesterday') : Number.isFinite(updated.getTime()) ? date.format(updated) : null;
    const preview = item.lastMessagePreview?.replace(/\s+/g, ' ').trim();
    return (
      <View>
        {firstInDay && label ? <Text variant="eyebrow" accessibilityRole="header" className="pt-3">{label}</Text> : null}
        <Pressable
          accessibilityRole="button"
          className="min-h-12 flex-row items-center gap-3 border-b border-border py-3 active:bg-muted"
          onPress={() => {
            Keyboard.dismiss();
            onSelectConversation(item.id);
          }}
        >
          <View className="min-w-0 flex-1 gap-1">
            <Text numberOfLines={2} className="font-semibold">{item.title}</Text>
            {preview ? <Text numberOfLines={2} className="text-sm leading-5 text-muted-foreground">{preview}</Text> : null}
            {label ? <Text numeric variant="caption">{t('chat.conversationPreview', {
              messages: item.messageCount, date: time.format(updated),
            })}</Text> : null}
          </View>
          <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
        </Pressable>
      </View>
    );
  }, [date, matches, onSelectConversation, t, time, todayStr, yesterdayStr]);

  return (
    <View className="min-h-0 flex-1 gap-3">
      {items.length || term ? (
        <SearchInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('chat.historySearch')}
          clearLabel={t('chat.clearSearch')}
          autoCorrect={false}
        />
      ) : null}
      {feed.isError && !feed.isFetchNextPageError ? <ErrorState onRetry={() => void feed.refetch()} /> : null}
      <FlatList
        data={matches}
        keyExtractor={item => item.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={historyContentStyle}
        refreshing={feed.isRefetching && !feed.isFetchingNextPage}
        onRefresh={() => void feed.refetch({ cancelRefetch: false })}
        ListEmptyComponent={feed.isPending ? <Skeleton className="h-24 w-full" /> : feed.isError ? null :
          term ? <Text className="py-3 text-sm text-muted-foreground" accessibilityLiveRegion="polite">{t('chat.noMatch')}</Text>
            : <EmptyState title={t('chat.noConversations')} message={t('chat.noConversationsHelp')} />}
        ListFooterComponent={feed.isFetchNextPageError ? <ErrorState onRetry={() => void feed.fetchNextPage()} />
          : feed.hasNextPage ? <Button className="mt-3" variant="outline" loading={feed.isFetchingNextPage}
            onPress={() => void feed.fetchNextPage({ cancelRefetch: false })}>{t('chat.loadMore')}</Button> : null}
        renderItem={renderItem}
      />
    </View>
  );
}

export function TutorHistoryScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();

  return (
    <Screen scroll={false} contentWidth="reading">
      <KeyboardAvoidingView behavior="padding" automaticOffset className="min-h-0 flex-1 gap-3">
        <View className="flex-row flex-wrap items-center justify-between gap-x-2">
          <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.tabs.home} />
          <Button
            size="sm"
            className="min-h-12 max-w-full"
            leftIcon={<Icon icon={Plus} tone="primaryForeground" accessible={false} />}
            onPress={() => {
              Keyboard.dismiss();
              router.push(buildTutorConversationRoute('new'));
            }}
          >
            {t('chat.newConversation')}
          </Button>
        </View>
        <Text variant="h1" accessibilityRole="header">{t('chat.history')}</Text>
        <TutorHistoryContent onSelectConversation={(id) => router.push(buildTutorConversationRoute(id))} />
      </KeyboardAvoidingView>
    </Screen>
  );
}
