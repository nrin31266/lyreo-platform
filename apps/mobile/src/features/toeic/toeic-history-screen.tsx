import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { useAssessmentSessionsInfinite } from '@/features/assessment/assessment-queries';
import type { AssessmentSessionHistory, AssessmentSessionStatus } from '@/features/assessment/assessment-types';
import { AssessmentSessionCard } from '@/features/assessment/components/assessment-session-card';
import { GrammarListSkeleton } from '@/features/grammar/components/grammar-list-skeleton';
import { APP_ROUTES } from '@/navigation/routes';
import { buildToeicSessionRoute } from '@/navigation/toeic-route';
import { toeicErrorKey, toeicModeKey } from './toeic-presentation';
import type { ToeicSessionMode } from './toeic-types';

const STATUS_LABELS = { OPEN: 'toeic.open', SUBMITTED: 'toeic.submitted', EXPIRED: 'toeic.expiredFilter' } as const;
const rowKey = (item: AssessmentSessionHistory) => item.id;

export function ToeicHistoryScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const [status, setStatus] = useState<AssessmentSessionStatus>();
  const [mode, setMode] = useState<ToeicSessionMode>();
  const history = useAssessmentSessionsInfinite({ domain: 'toeic', status });
  const { refetch: refetchHistory } = history;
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
  const items = useMemo(
    () => history.data?.pages.flatMap((page) => page.items).filter((item) => !mode || item.mode === mode) ?? [],
    [history.data, mode],
  );
  const open = useCallback((sessionId: string) => router.push(buildToeicSessionRoute({ kind: 'RESUME', sessionId })), [router]);
  const renderItem = useCallback(
    ({ item }: { item: AssessmentSessionHistory }) => (
      <AssessmentSessionCard session={item} onPress={(chosen) => open(chosen.id)} />
    ),
    [open],
  );

  return (
    <Screen scroll={false} contentWidth="catalog">
      <StudySessionHeader
        backLabel={t('settings.back')}
        onBack={() => (router.canGoBack() ? router.back() : router.replace(APP_ROUTES.tabs.practice))}
      />
      <ScreenHeader title={t('toeic.history')} />
      <ScrollView
        horizontal
        className="grow-0 shrink-0"
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="items-center gap-1.5 py-2.5 pr-2"
      >
        {([undefined, 'OPEN', 'SUBMITTED', 'EXPIRED'] as const).map((value) => (
          <Chip
            key={value ?? 'all'}
            label={t(value ? STATUS_LABELS[value] : 'toeic.all')}
            selected={status === value}
            onPress={() => setStatus(value)}
          />
        ))}
        <View className="mx-1 h-5 w-px bg-border" />
        {(['FULL_TEST', 'DRILL', 'STUDY'] as const).map((value) => (
          <Chip
            key={value}
            label={t(toeicModeKey(value))}
            selected={mode === value}
            onPress={() => setMode((prev) => (prev === value ? undefined : value))}
          />
        ))}
      </ScrollView>
      <FlashList
        data={items}
        keyExtractor={rowKey}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        refreshing={history.isRefetching}
        onRefresh={() => void history.refetch()}
        onEndReached={() => { if (history.hasNextPage && !history.isFetching) void history.fetchNextPage(); }}
        ListEmptyComponent={
          history.isPending ? (
            <GrammarListSkeleton rows={4} />
          ) : history.isError && !history.data ? (
            <ErrorState message={t(toeicErrorKey(history.error), { seconds: 30 })} onRetry={() => void history.refetch()} />
          ) : !history.hasNextPage ? (
            <EmptyState title={t('toeic.emptyHistory')} icon={<Mascot mood="empty-chest" size="sm" />} />
          ) : null
        }
        ListFooterComponent={
          history.hasNextPage ? (
            <View className="py-4">
              {history.isFetchingNextPage ? (
                <LoadingState label={t('toeic.more')} />
              ) : (
                <Button variant="outline" onPress={() => void history.fetchNextPage()}>{t('toeic.more')}</Button>
              )}
            </View>
          ) : null
        }
      />
    </Screen>
  );
}
