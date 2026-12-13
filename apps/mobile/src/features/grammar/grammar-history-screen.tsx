import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Chip } from '@/components/ui/chip';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { AssessmentSessionCard } from '@/features/assessment/components/assessment-session-card';
import { useAssessmentSessionsInfinite } from '@/features/assessment/assessment-queries';
import type { AssessmentSessionStatus } from '@/features/assessment/assessment-types';
import { buildGrammarQuizRoute, leaveGrammar } from '@/navigation/grammar-route';
import { spacing } from '@/theme';
import { GrammarListSkeleton } from './components/grammar-list-skeleton';
import { grammarErrorKey } from './grammar-presentation';

type HistoryFilter = 'ALL' | AssessmentSessionStatus;

export function GrammarHistoryScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const [filter, setFilter] = useState<HistoryFilter>('ALL');
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const historyQuery = useAssessmentSessionsInfinite({
    domain: 'grammar',
    status: filter === 'ALL' ? undefined : filter,
    size: 20,
  });
  const { refetch: refetchHistory } = historyQuery;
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
      await historyQuery.refetch();
    } finally {
      setManualRefreshing(false);
    }
  }, [historyQuery]);

  const items = useMemo(
    () => historyQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [historyQuery.data],
  );

  const header = useMemo(
    () => (
      <View className="gap-3 pb-2">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => leaveGrammar(router)} />
        <ScreenHeader
          title={t('grammar.historyTitle')}
          description={t('grammar.historySubtitle')}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-2">
          <Chip
            label={t('grammar.historyFilters.ALL')}
            selected={filter === 'ALL'}
            onPress={() => setFilter('ALL')}
          />
          <Chip
            label={t('grammar.historyFilters.OPEN')}
            selected={filter === 'OPEN'}
            onPress={() => setFilter('OPEN')}
          />
          <Chip
            label={t('grammar.historyFilters.SUBMITTED')}
            selected={filter === 'SUBMITTED'}
            onPress={() => setFilter('SUBMITTED')}
          />
          <Chip
            label={t('grammar.historyFilters.EXPIRED')}
            selected={filter === 'EXPIRED'}
            onPress={() => setFilter('EXPIRED')}
          />
        </ScrollView>
      </View>
    ),
    [filter, router, t],
  );

  return (
    <Screen scroll={false} edges={['top', 'bottom']} contentWidth="reading">
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        onEndReached={() => {
          if (historyQuery.hasNextPage && !historyQuery.isFetchingNextPage) {
            void historyQuery.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
        ListHeaderComponent={header}
        renderItem={({ item }) => (
          <AssessmentSessionCard
            session={item}
            onPress={(chosen) =>
              router.push(buildGrammarQuizRoute({ kind: 'RESUME', sessionId: chosen.id }))
            }
          />
        )}
        ListFooterComponent={
          historyQuery.isFetchingNextPage ? (
            <View className="py-4">
              <LoadingState label={t('grammar.loadingMore')} />
            </View>
          ) : null
        }
        ListEmptyComponent={
          historyQuery.isLoading ? (
            <GrammarListSkeleton rows={4} />
          ) : historyQuery.isError ? (
            <ErrorState
              message={t(grammarErrorKey(historyQuery.error))}
              onRetry={() => void historyQuery.refetch()}
            />
          ) : (
            <EmptyState
              title={t('grammar.historyEmptyTitle')}
              message={t('grammar.historyEmptyMessage')}
              icon={<Mascot mood="empty-chest" size="sm" />}
            />
          )
        }
      />
    </Screen>
  );
}
