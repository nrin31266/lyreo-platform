import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Check, Clock, History, Volume2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { LessonSentence } from '../types';
import { getLessonAttempts, getShadowingAttempt } from './shadowing-api';
import { ShadowingFeedbackCard } from './shadowing-feedback-card';
import {
  SHADOWING_PASS_SCORE,
  isWithinAudioRetentionWindow,
  parseAttemptResult,
  shadowingScoreTone,
} from './shadowing-logic';
import type { LessonAttemptItem } from './shadowing-types';
import { useShadowingAttemptPlayer } from './use-shadowing-attempt-player';

type HistoryScope = 'sentence' | 'lesson';

const dateFormatters = new Map<string, Intl.DateTimeFormat>();
function formatAttemptTimestamp(iso: string, language: string): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  const locale = language.startsWith('vi') ? 'vi-VN' : 'en-US';
  let formatter = dateFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    dateFormatters.set(locale, formatter);
  }
  return formatter.format(parsed);
}

export function ShadowingHistorySheet({
  open,
  onClose,
  lessonId,
  activityId,
  currentSentenceId,
  sentences,
  isReferencePlaying,
  onPlaySentenceReference,
  onPauseReference,
  onJumpToSentence,
  onLookupWord,
}: {
  open: boolean;
  onClose: () => void;
  lessonId: string;
  activityId: string;
  currentSentenceId: string;
  sentences: readonly LessonSentence[];
  isReferencePlaying: boolean;
  onPlaySentenceReference: (sentence: LessonSentence) => void;
  onPauseReference: () => void;
  onJumpToSentence: (sentenceIndex: number) => void;
  onLookupWord: (sentence: LessonSentence, term: string) => void;
}) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const client = useApiClient();

  const [scope, setScope] = useState<HistoryScope>('sentence');
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<LessonAttemptItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<LessonAttemptItem | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedItem(null);
      return;
    }
    setPage(0);
    setItems([]);
    setSelectedItem(null);
  }, [open, scope, currentSentenceId, activityId]);

  const queryParams = useMemo(
    () => ({
      activityId,
      activityType: 'SHADOWING' as const,
      ...(scope === 'sentence' ? { sentenceId: currentSentenceId } : {}),
      page,
      size: 20,
    }),
    [activityId, currentSentenceId, page, scope],
  );

  const historyQuery = useQuery({
    queryKey: queryKeys.lessons.attempts(lessonId, queryParams),
    enabled: open,
    queryFn: ({ signal }) => getLessonAttempts(client, lessonId, queryParams, signal),
  });

  useEffect(() => {
    const pageData = historyQuery.data;
    if (!pageData) return;
    setItems((prev) => {
      if (pageData.page === 0) return pageData.items;
      const seen = new Set(prev.map((row) => row.attemptId));
      const appended = pageData.items.filter((row) => !seen.has(row.attemptId));
      return [...prev, ...appended];
    });
  }, [historyQuery.data]);

  const detailAttemptQuery = useQuery({
    queryKey: queryKeys.lessons.shadowingAttempt(selectedItem?.attemptId ?? 'none'),
    enabled: open && Boolean(selectedItem),
    retry: false,
    queryFn: ({ signal }) => getShadowingAttempt(client, selectedItem!.attemptId, signal),
  });

  const parsedDetail = useMemo(() => {
    if (detailAttemptQuery.data?.result) return detailAttemptQuery.data.result;
    return selectedItem ? parseAttemptResult(selectedItem.detail) : null;
  }, [detailAttemptQuery.data?.result, selectedItem]);

  const audioAvailable = Boolean(detailAttemptQuery.data?.audioAvailable);
  const attemptPlayer = useShadowingAttemptPlayer({
    attemptId: open && selectedItem ? selectedItem.attemptId : null,
    audioAvailable,
    expiresAt: detailAttemptQuery.data?.expiresAt,
    words: parsedDetail?.words ?? [],
    onBeforePlay: onPauseReference,
  });

  const pauseAttemptAudio = attemptPlayer.pause;
  useEffect(() => {
    if (!open || !selectedItem) {
      pauseAttemptAudio();
    }
  }, [open, pauseAttemptAudio, selectedItem]);

  const sentenceIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    sentences.forEach((sentence, index) => {
      map.set(sentence.id, index);
    });
    return map;
  }, [sentences]);

  const selectedSentenceIndex = selectedItem
    ? sentenceIndexMap.get(selectedItem.sentenceId) ?? -1
    : -1;
  const selectedSentence = selectedSentenceIndex >= 0
    ? sentences[selectedSentenceIndex]
    : undefined;

  const handleClose = () => {
    attemptPlayer.pause();
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      scrollable={Boolean(selectedItem)}
      title={t('lessons.shadowing.history.title')}
      closeLabel={t('common:actions.close')}
    >
      {selectedItem ? (
        <View className="gap-3 pb-3">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Icon icon={ArrowLeft} size={15} />}
              onPress={() => {
                attemptPlayer.pause();
                setSelectedItem(null);
              }}
            >
              {t('lessons.shadowing.history.backToList')}
            </Button>

            {selectedSentenceIndex >= 0 && selectedItem.sentenceId !== currentSentenceId ? (
              <Button
                size="sm"
                variant="outline"
                onPress={() => {
                  attemptPlayer.pause();
                  handleClose();
                  onJumpToSentence(selectedSentenceIndex);
                }}
              >
                {t('lessons.shadowing.history.jumpToSentence')}
              </Button>
            ) : null}
          </View>

          <View className="flex-row flex-wrap items-center gap-2">
            {selectedSentenceIndex >= 0 ? (
              <Badge
                tone="outline"
                label={t('lessons.shadowing.history.sentenceTag', { number: selectedSentenceIndex + 1 })}
              />
            ) : null}
            <Text variant="caption" className="text-muted-foreground">
              {formatAttemptTimestamp(selectedItem.createdAt, i18n.language)}
            </Text>
          </View>

          {detailAttemptQuery.isLoading ? (
            <View className="flex-row items-center gap-2 rounded-xl bg-muted/60 px-3 py-2">
              <Icon icon={Clock} size={14} tone="muted" />
              <Text variant="caption" className="text-muted-foreground">
                {t('lessons.shadowing.history.loadingDetail')}
              </Text>
            </View>
          ) : null}

          {parsedDetail ? (
            <ShadowingFeedbackCard
              referenceText={
                detailAttemptQuery.data?.referenceText
                ?? selectedItem.expectedText
                ?? selectedSentence?.text
                ?? ''
              }
              result={parsedDetail}
              audioAvailable={audioAvailable}
              attemptPlayer={attemptPlayer}
              isReferencePlaying={isReferencePlaying}
              onToggleReference={() => {
                if (isReferencePlaying) {
                  onPauseReference();
                } else if (selectedSentence) {
                  attemptPlayer.pause();
                  onPlaySentenceReference(selectedSentence);
                }
              }}
              onLookupWord={(term) => {
                if (selectedSentence) {
                  onLookupWord(selectedSentence, term);
                }
              }}
            />
          ) : detailAttemptQuery.isError ? (
            <ErrorState
              message={t('lessons.shadowing.errors.loadAttemptFailed')}
              onRetry={() => void detailAttemptQuery.refetch()}
            />
          ) : (
            <LoadingState label={t('lessons.shadowing.status.LOADING')} />
          )}
        </View>
      ) : (
        <View className="gap-3 pb-3">
          <SegmentedControl
            value={scope}
            accessibilityLabel={`${t('lessons.shadowing.history.thisSentence')} / ${t('lessons.shadowing.history.wholeLesson')}`}
            options={[
              { value: 'sentence', label: t('lessons.shadowing.history.thisSentence') },
              { value: 'lesson', label: t('lessons.shadowing.history.wholeLesson') },
            ]}
            onValueChange={(nextScope) => {
              setScope(nextScope);
              setPage(0);
              setItems([]);
            }}
          />

          {historyQuery.isLoading && items.length === 0 ? (
            <LoadingState label={t('common:status.loading')} />
          ) : historyQuery.isError && items.length === 0 ? (
            <ErrorState
              message={t('lessons.shadowing.history.loadFailed')}
              onRetry={() => void historyQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              icon={<Icon icon={History} tone="muted" />}
              title={t(
                scope === 'sentence'
                  ? 'lessons.shadowing.history.emptySentence'
                  : 'lessons.shadowing.history.emptyLesson',
              )}
            />
          ) : (
            <FlatList
              data={items}
              keyExtractor={(item) => item.attemptId}
              showsVerticalScrollIndicator={false}
              style={{ maxHeight: 380 }}
              contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
              renderItem={({ item }) => {
                const sentenceIdx = sentenceIndexMap.get(item.sentenceId);
                const passed = item.serverScore >= SHADOWING_PASS_SCORE;
                const scoreTone = shadowingScoreTone(item.serverScore);
                const mayHaveAudio = isWithinAudioRetentionWindow(item.createdAt);
                return (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSelectedItem(item)}
                    className="gap-1.5 rounded-xl border p-3 active:opacity-80"
                    style={{
                      borderColor: colors.border,
                      backgroundColor: colors.surface,
                    }}
                  >
                    <View className="flex-row items-center justify-between gap-2">
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <Badge
                          tone={scoreTone}
                          label={`${item.serverScore}%`}
                          icon={passed ? <Icon icon={Check} size={11} tone="success" /> : undefined}
                        />
                        {scope === 'lesson' && sentenceIdx !== undefined ? (
                          <Badge
                            tone="outline"
                            label={t('lessons.shadowing.history.sentenceTag', { number: sentenceIdx + 1 })}
                          />
                        ) : null}
                      </View>
                      <View className="flex-row items-center gap-1">
                        <Icon
                          icon={mayHaveAudio ? Volume2 : Clock}
                          size={12}
                          tone={mayHaveAudio ? 'primary' : 'muted'}
                        />
                        <Text variant="micro" className="text-muted-foreground">
                          {t(
                            mayHaveAudio
                              ? 'lessons.shadowing.history.audioAvailableHint'
                              : 'lessons.shadowing.history.audioExpiredHint',
                          )}
                        </Text>
                      </View>
                    </View>

                    {item.expectedText ? (
                      <Text variant="caption" numberOfLines={2} className="font-medium text-foreground">
                        {item.expectedText}
                      </Text>
                    ) : null}

                    <Text variant="micro" className="text-muted-foreground">
                      {formatAttemptTimestamp(item.createdAt, i18n.language)}
                    </Text>
                  </Pressable>
                );
              }}
              ListFooterComponent={
                historyQuery.data?.hasMore ? (
                  <View className="pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={historyQuery.isFetching}
                      onPress={() => setPage((prev) => prev + 1)}
                    >
                      {t('lessons.shadowing.history.loadMore')}
                    </Button>
                  </View>
                ) : null
              }
            />
          )}
        </View>
      )}
    </Sheet>
  );
}
