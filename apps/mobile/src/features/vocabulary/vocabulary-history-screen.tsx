import { ChevronRight, Play } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { FlatList, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { APP_ROUTES } from '@/navigation/routes';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';
import { listPracticeSessions } from './study-practice-api';
import { formatSessionTimeLeft } from './study-practice-helpers';
import type { PracticeSessionSummary } from './study-practice-types';
import { PRACTICE_MODE_META } from './components/practice-mode-meta';
import { cn } from '@/lib/utils';

type HistoryFilter = 'ALL' | 'OPEN' | 'SUBMITTED';

export function VocabularyHistoryScreen({
  packId,
  unitId,
}: {
  packId?: string | null;
  unitId?: string | null;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const statusParam = filter === 'ALL' ? undefined : filter;
  const query = useInfiniteQuery({
    queryKey: queryKeys.vocabulary.sessionList({
      ...(packId ? { packId } : {}),
      ...(unitId ? { unitId } : {}),
      ...(statusParam ? { status: statusParam } : {}),
      size: 20,
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      listPracticeSessions(
        client,
        {
          ...(packId ? { packId } : {}),
          ...(unitId ? { unitId } : {}),
          ...(statusParam ? { status: statusParam } : {}),
          page: pageParam,
          size: 20,
        },
        signal,
      ),
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 15_000,
    refetchOnMount: true,
  });
  const { refetch: refetchHistory } = query;
  const didMountRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (!didMountRef.current) {
        didMountRef.current = true;
        return;
      }
      void refetchHistory();
    }, [refetchHistory]),
  );

  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setManualRefreshing(false);
    }
  }, [query]);

  const items = useMemo(
    () => query.data?.pages.flatMap((page) => page.items) ?? [],
    [query.data],
  );

  const openItem = (item: PracticeSessionSummary) => {
    if (item.mode === 'GUESS_WORD') {
      router.push(
        buildVocabularyGuessRoute({
          kind: 'RESUME',
          sessionId: item.id,
          ...(item.unitId ? { unitId: item.unitId } : {}),
        }),
      );
      return;
    }
    router.push(
      buildVocabularyPracticeRoute({
        kind: 'RESUME',
        sessionId: item.id,
        ...(item.unitId ? { unitId: item.unitId } : {}),
      }),
    );
  };

  return (
    <Screen scroll={false} contentWidth="reading" contentClassName="gap-2.5">
      <StudySessionHeader
        backLabel={t('lexicon.back')}
        title={t('vocabularyPractice.historyTitle')}
        onBack={() => {
          if (router.canGoBack()) router.back();
          else router.replace(APP_ROUTES.tabs.vocabulary);
        }}
      />

      <UnderlineTabs
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: 'ALL', label: t('vocabularyPractice.historyFilterAll') },
          { value: 'OPEN', label: t('vocabularyPractice.historyFilterOpen') },
          { value: 'SUBMITTED', label: t('vocabularyPractice.historyFilterSubmitted') },
        ]}
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24, flexGrow: 1 }}
        ListEmptyComponent={
          query.isPending ? (
            <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  className={cn(
                    'flex-row items-center gap-3 px-3.5 py-2.5',
                    idx < 2 && 'border-b border-border/40',
                  )}
                >
                  <Skeleton className="h-10 w-10 rounded-md" />
                  <View className="flex-1 gap-1.5">
                    <Skeleton className="h-4 w-1/2 rounded-sm" />
                    <Skeleton className="h-3 w-3/4 rounded-sm" />
                  </View>
                </View>
              ))}
            </View>
          ) : query.isError ? (
            <ErrorState
              message={t('vocabularyPractice.errors.load')}
              onRetry={() => void query.refetch()}
            />
          ) : (
            <EmptyState
              title={t('vocabularyPractice.historyEmpty')}
              message={t('vocabularyPractice.historyEmptyMessage')}
            />
          )
        }
        renderItem={({ item, index }) => {
          const meta = PRACTICE_MODE_META[item.mode] ?? PRACTICE_MODE_META.MIXED;
          const timeLeft = formatSessionTimeLeft(item.expiresAt);
          const isOpen = item.status === 'OPEN' && timeLeft.kind !== 'expired';
          const isSubmitted = item.status === 'SUBMITTED';
          const isFirst = index === 0;
          const isLast = index === items.length - 1;

          return (
            <AnimatedPressable
              accessibilityRole="button"
              className={cn(
                'flex-row items-center gap-3 border-x border-border/70 bg-surface px-3.5 py-2.5',
                isFirst && 'rounded-t-lg border-t',
                isLast && 'rounded-b-lg border-b',
                !isLast && 'border-b border-border/40',
              )}
              onPress={() => openItem(item)}
            >
              <View className={cn('h-10 w-10 items-center justify-center rounded-md', meta.bgClass)}>
                <Icon icon={meta.icon} size="control" tone={meta.tone} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <View className="flex-row flex-wrap items-center gap-1.5">
                  <Text className="font-semibold" numberOfLines={1}>
                    {t(`vocabularyStudy.modes.${item.mode}`)}
                  </Text>
                  <Badge
                    label={t(
                      isOpen
                        ? 'vocabularyPractice.historyStatusOpen'
                        : isSubmitted
                          ? 'vocabularyPractice.historyStatusSubmitted'
                          : 'vocabularyPractice.historyStatusExpired',
                    )}
                    tone={isOpen ? 'primary' : isSubmitted ? 'success' : 'outline'}
                  />
                </View>
                <Text variant="caption" className="text-muted-foreground" numberOfLines={1}>
                  {item.unitTitle ? `${item.unitTitle} · ` : ''}
                  {isSubmitted && item.correctCount !== null && item.totalCount !== null
                    ? t('vocabularyPractice.historyScore', {
                        correct: item.correctCount,
                        total: item.totalCount,
                      })
                    : t('vocabularyPractice.historyQuestions', { count: item.questionCount })}
                </Text>
              </View>
              <Icon
                icon={isOpen ? Play : ChevronRight}
                size="inline"
                tone={isOpen ? 'primary' : 'muted'}
              />
            </AnimatedPressable>
          );
        }}
      />
    </Screen>
  );
}
