import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  LayoutGrid,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { AskAiTrigger } from '@/features/chat/ask-ai-trigger';
import { queryKeys } from '@/api/query-keys';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { cn } from '@/lib/utils';
import { CurriculumNextStepBar } from '@/features/curriculum/curriculum-study';
import type { CurriculumContext } from '@/navigation/routes';
import type { PlaybackController } from '@/media';
import { formatTimeMs } from '@/media/types';
import { checkDictationProgress } from '../api';
import { KaraokeSentenceText } from '../components/karaoke-sentence-text';
import { ContextSection } from '../lesson-context-section';
import { createDictationSubmission, type DictationSubmission } from '../lesson-logic';
import {
  toStudyDisplayPreferences,
  useLessonModeSettings,
} from '../lesson-mode-settings-store';
import { LessonTransportBar } from '../lesson-transport-bar';
import type {
  DictationProgressResult,
  LessonActivity,
  LessonAnnotation,
  LessonSentence,
} from '../types';
import { type LessonTransportMode, useLessonSentenceTransport } from '../use-lesson-sentence-transport';
import {
  type TextSelection,
  annotateWordPool,
  computeWrongWordCursorOffset,
  insertWordAtCursor,
  removeWordOccurrence,
} from './dictation-logic';

function countWords(value: string): number {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export const DictationPractice = memo(function DictationPractice({
  lessonId,
  activityId,
  data,
  queryKey,
  controller,
  onAnnotation,
  onLookupWord,
  isUpdating,
  curriculumContext,
}: {
  lessonId: string;
  activityId: string;
  data: LessonActivity;
  queryKey: readonly unknown[];
  controller: PlaybackController | null;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
  onLookupWord?: (sentence: LessonSentence, term: string) => void;
  isUpdating: boolean;
  curriculumContext?: CurriculumContext;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { settings, patchSettings } = useLessonModeSettings('DICTATION');
  const display = useMemo(() => toStudyDisplayPreferences('DICTATION', settings), [settings]);

  const [index, setIndex] = useState(() => {
    const firstUnattempted = data.sentences.findIndex((item) => !item.attempted);
    return Math.max(0, firstUnattempted);
  });
  const [sentencePickerOpen, setSentencePickerOpen] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<LessonTransportMode>('pauseAfterSentence');
  const [answer, setAnswer] = useState('');
  const [controlledSelection, setControlledSelection] = useState<TextSelection | undefined>(undefined);
  const [progressResult, setProgressResult] = useState<DictationProgressResult | null>(null);
  const [revealedMap, setRevealedMap] = useState<Record<string, { text: string; translation?: string | null }>>({});
  const [hideReveal, setHideReveal] = useState(false);
  const [tapped, setTapped] = useState<Set<string>>(new Set());

  const inputRef = useRef<TextInput | null>(null);
  const selectionRef = useRef<TextSelection>({ start: 0, end: 0 });
  const mountedRef = useRef(true);
  const autoReplayRef = useRef(settings.autoReplayOnCheck);
  autoReplayRef.current = settings.autoReplayOnCheck;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sentence = data.sentences[Math.min(index, Math.max(0, data.sentences.length - 1))];
  const activeSentenceIdRef = useRef<string | undefined>(sentence?.id);
  activeSentenceIdRef.current = sentence?.id;
  const pendingSubmissionRef = useRef<DictationSubmission | null>(null);
  const transportRef = useRef<ReturnType<typeof useLessonSentenceTransport> | null>(null);

  const focusInputAt = useCallback((offset?: number) => {
    const nextPos = Math.max(0, offset ?? selectionRef.current.end);
    const nextSel = { start: nextPos, end: nextPos };
    selectionRef.current = nextSel;
    setControlledSelection(nextSel);
    requestAnimationFrame(() => {
      if (!mountedRef.current) return;
      inputRef.current?.focus();
    });
  }, []);

  const checkMutation = useMutation({
    mutationFn: ({
      sentenceId,
      value,
      revealFull,
      idempotencyKey,
    }: {
      sentenceId: string;
      value: string;
      revealFull: boolean;
      idempotencyKey?: string;
    }) => checkDictationProgress(client, lessonId, activityId, sentenceId, value, revealFull, idempotencyKey),
    onSuccess: async (next, variables) => {
      if (variables.revealFull === false) {
        pendingSubmissionRef.current = null;
      }
      if (next.expectedText) {
        setRevealedMap((prev) => ({
          ...prev,
          [variables.sentenceId]: { text: next.expectedText!, translation: next.translation },
        }));
      }
      if (activeSentenceIdRef.current === variables.sentenceId) {
        setProgressResult(next);
        setHideReveal(false);

        if (!next.matched && !variables.revealFull) {
          const offset = computeWrongWordCursorOffset(variables.value, next.firstWrongWordIndex);
          focusInputAt(offset);
          if (autoReplayRef.current) {
            transportRef.current?.replayCurrent();
          }
        }
      }
      if (next.matched && next.sentence) {
        queryClient.setQueryData<LessonActivity>(queryKey, (current) => (current ? {
          ...current,
          activity: {
            ...current.activity,
            completedItems: next.completedItems ?? current.activity.completedItems,
            totalItems: next.totalItems ?? current.activity.totalItems,
            status: next.activityCompleted
              ? 'COMPLETED'
              : current.activity.status === 'COMPLETED'
                ? 'COMPLETED'
                : 'IN_PROGRESS',
            bestScore: Math.max(current.activity.bestScore ?? 0, 100),
          },
          sentences: current.sentences.map((item) => (item.id === next.sentence!.id ? next.sentence! : item)),
        } : current));
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: queryKeys.lessons.all() }),
          queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
          queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
          queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() }),
        ]);
      }
    },
  });

  const resetSentenceUi = useCallback((nextIndex: number) => {
    pendingSubmissionRef.current = null;
    setIndex(nextIndex);
    setAnswer('');
    setProgressResult(null);
    setHideReveal(false);
    setTapped(new Set());
    checkMutation.reset();
    focusInputAt(0);
  }, [checkMutation, focusInputAt]);

  const practiced = usePracticeActivity(
    isUpdating || checkMutation.isPending ? undefined : activityId, controller,
  );
  const transport = useLessonSentenceTransport({
    controller,
    sentences: data.sentences,
    activeIndex: index,
    mode: playbackMode,
    resetKey: activityId,
    onModeChange: setPlaybackMode,
    onSelectIndex: (nextIndex) => resetSentenceUi(nextIndex),
  });
  transportRef.current = transport;

  const currentSentence = (progressResult?.matched && progressResult.sentence)
    ? progressResult.sentence
    : sentence;

  const wordPoolChips = useMemo(
    () => (
      sentence && sentence.wordPool.length > 0
        ? annotateWordPool(sentence.wordPool, answer, progressResult?.nextHintWord)
        : []
    ),
    [answer, progressResult?.nextHintWord, sentence],
  );

  const cachedReveal = sentence ? revealedMap[sentence.id] : undefined;
  const displayExpectedText = progressResult?.expectedText
    ?? cachedReveal?.text
    ?? currentSentence?.expectedText
    ?? currentSentence?.text
    ?? '';
  const displayTranslation = progressResult?.translation
    ?? cachedReveal?.translation
    ?? currentSentence?.translation;
  const hasMaskedWords = Boolean(currentSentence?.words.some((word) => word.masked));

  const karaokeSentence = useMemo<LessonSentence | null>(() => {
    if (!currentSentence) return null;
    return {
      ...currentSentence,
      text: displayExpectedText,
      expectedText: displayExpectedText,
      words: hasMaskedWords ? [] : currentSentence.words,
    };
  }, [currentSentence, displayExpectedText, hasMaskedWords]);

  const handlePrev = useCallback(() => {
    transportRef.current?.jumpDelta(-1, true);
  }, []);

  const handleNext = useCallback(() => {
    transportRef.current?.jumpDelta(1, true);
  }, []);

  const handleReplaySentence = useCallback(() => {
    transportRef.current?.replayCurrent();
    focusInputAt(selectionRef.current.end);
  }, [focusInputAt]);

  const handleToggleWordPool = useCallback(() => {
    patchSettings({ wordPool: !settings.wordPool });
  }, [patchSettings, settings.wordPool]);

  const handleOpenSentencePicker = useCallback(() => {
    setSentencePickerOpen(true);
  }, []);

  const handleCloseSentencePicker = useCallback(() => {
    setSentencePickerOpen(false);
  }, []);

  const transportExtras = useMemo(
    () => (
      <>
        <IconButton
          accessibilityLabel={t('lessons.dictation.wordPoolToggle')}
          accessibilityState={{ selected: settings.wordPool }}
          variant={settings.wordPool ? 'default' : 'outline'}
          size="xs"
          hitSlop={6}
          icon={(
            <Icon
              icon={LayoutGrid}
              size={15}
              tone={settings.wordPool ? 'primaryForeground' : 'muted'}
              accessible={false}
            />
          )}
          onPress={handleToggleWordPool}
        />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('lessons.dictation.sentenceListLabel')}
          onPress={handleOpenSentencePicker}
          hitSlop={6}
          className="min-h-8 flex-row items-center gap-0.5 rounded-full border border-border/70 bg-surface-elevated px-2 py-1 active:opacity-80"
        >
          <Text variant="micro" numeric className="font-bold text-foreground">
            {`${index + 1}/${data.sentences.length}`}
          </Text>
          <Icon icon={ChevronDown} size={12} tone="muted" accessible={false} />
        </Pressable>
      </>
    ),
    [data.sentences.length, handleOpenSentencePicker, handleToggleWordPool, index, settings.wordPool, t],
  );

  const onLookupWordRef = useRef(onLookupWord);
  onLookupWordRef.current = onLookupWord;
  const currentSentenceRef = useRef(currentSentence);
  currentSentenceRef.current = currentSentence;

  const handleLookupKaraokeWord = useMemo(
    () =>
      onLookupWord
        ? (term: string) => {
            transportRef.current?.pause();
            if (currentSentenceRef.current) {
              onLookupWordRef.current?.(currentSentenceRef.current, term);
            }
          }
        : undefined,
    [onLookupWord],
  );

  const handleContextReveal = useCallback((key: string) => {
    setTapped((current) => new Set(current).add(key));
  }, []);

  const onAnnotationRef = useRef(onAnnotation);
  onAnnotationRef.current = onAnnotation;
  const handleContextAnnotation = useCallback((annotation: LessonAnnotation) => {
    if (currentSentenceRef.current) {
      onAnnotationRef.current(currentSentenceRef.current, annotation);
    }
  }, []);

  if (!sentence || !currentSentence || !karaokeSentence) {
    return <Text>{t('lessons.dictation.noSentences')}</Text>;
  }

  const progress = data.sentences.length > 0 ? ((index + 1) / data.sentences.length) * 100 : 0;
  const totalWords = progressResult?.totalWords
    ?? (sentence.words.length > 0 ? sentence.words.length : countWords(sentence.expectedText ?? sentence.text));
  const typedWords = countWords(answer);
  const hasRevealedContent = !hideReveal && Boolean(
    currentSentence.attempted
    || progressResult?.revealed
    || progressResult?.matched
    || cachedReveal,
  );

  const changeSentence = (nextIndex: number, autoPlay = false) => {
    if (nextIndex < 0 || nextIndex >= data.sentences.length) return;
    const target = data.sentences[nextIndex];
    if (!target) return;
    resetSentenceUi(nextIndex);
    if (autoPlay) {
      transport.playSentence(target);
    } else {
      transport.pause();
    }
  };

  const handleWordPoolPress = (chip: { word: string; used: boolean }) => {
    if (checkMutation.isPending) return;
    practiced();
    const { nextAnswer, nextCursor } = chip.used
      ? removeWordOccurrence(answer, chip.word)
      : insertWordAtCursor(answer, selectionRef.current, chip.word, 1000);
    setAnswer(nextAnswer);
    if (checkMutation.isError) checkMutation.reset();
    focusInputAt(nextCursor);
  };

  return (
    <View className="gap-3">
      <LessonTransportBar
        controller={controller}
        canPrev={index > 0}
        canNext={index < data.sentences.length - 1}
        hasRange={Boolean(transport.currentRange)}
        isRepeating={transport.isRepeating}
        onPrev={handlePrev}
        onNext={handleNext}
        onReplay={handleReplaySentence}
        onTogglePlay={transport.togglePlay}
        onToggleLoop={transport.toggleLoop}
        onCycleSpeed={transport.cycleRate}
        variant="docked"
        extras={transportExtras}
      />

      <Card className="gap-2.5 border-border/70 bg-surface" padding="sm">
        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} />

        {!currentSentence.attempted && !isUpdating && currentSentence.text ? (
          <Text variant="caption" className="text-muted-foreground">
            {currentSentence.text}
          </Text>
        ) : null}

        {data.properNounHints && !isUpdating && sentence.properNounHints.length > 0 ? (
          <View className="flex-row flex-wrap items-center gap-1.5 rounded-xl bg-muted/60 px-3 py-2">
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {t('lessons.dictation.properNouns')}:
            </Text>
            <Text variant="caption" className="font-semibold text-foreground">
              {sentence.properNounHints.map((hint) => hint.surfaceText).join(' · ')}
            </Text>
          </View>
        ) : null}

        <View className="gap-1.5">
          <View className="flex-row items-center justify-between">
            <Text variant="caption" className="font-medium text-muted-foreground">
              {t('lessons.dictation.answerLabel')}
            </Text>
            <Text variant="micro" numeric className="font-semibold text-muted-foreground">
              {t('lessons.dictation.wordCounter', { typed: typedWords, total: totalWords || typedWords })}
            </Text>
          </View>
          <Input
            ref={inputRef}
            accessibilityLabel={t('lessons.dictation.answerLabel')}
            aria-label={t('lessons.dictation.answerLabel')}
            placeholder={t('lessons.dictation.answerPlaceholder')}
            value={answer}
            selection={controlledSelection}
            onSelectionChange={(event) => {
              selectionRef.current = event.nativeEvent.selection;
              if (controlledSelection) {
                setControlledSelection(undefined);
              }
            }}
            onChangeText={(value) => {
              practiced();
              setControlledSelection(undefined);
              setAnswer(value);
              if (checkMutation.isError) checkMutation.reset();
            }}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            editable={!checkMutation.isPending}
            maxLength={1000}
            multiline
            className="min-h-20"
            textAlignVertical="top"
            error={checkMutation.isError ? t('lessons.dictation.submitFailed') : undefined}
          />
        </View>

        {!isUpdating && wordPoolChips.length > 0 ? (
          <View className="gap-2">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={LayoutGrid} size={13} tone="muted" accessible={false} />
                <Text variant="caption" className="font-medium text-muted-foreground">
                  {t('lessons.dictation.wordPool')}
                </Text>
              </View>
              <Text variant="micro" numeric className="text-muted-foreground">
                {`${wordPoolChips.filter((c) => c.used).length}/${wordPoolChips.length}`}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-1.5">
              {wordPoolChips.map((chip, wordIndex) => (
                <Pressable
                  key={`${chip.word}-${wordIndex}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: chip.used }}
                  disabled={checkMutation.isPending}
                  onPress={() => handleWordPoolPress(chip)}
                  className={cn(
                    'min-h-8 flex-row items-center gap-1 rounded-full border px-2.5 py-1 active:opacity-75 disabled:opacity-50',
                    chip.used
                      ? 'border-primary/25 bg-primary-subtle/50 opacity-70'
                      : chip.isNextHint
                        ? 'border-success bg-success-subtle'
                        : 'border-border bg-surface-elevated',
                  )}
                >
                  {chip.used ? <Icon icon={Check} size={12} tone="primary" accessible={false} /> : null}
                  <Text
                    variant="caption"
                    className={cn(
                      'font-medium',
                      chip.used
                        ? 'text-primary'
                        : chip.isNextHint
                          ? 'font-bold text-success'
                          : 'text-foreground',
                    )}
                  >
                    {chip.word}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <View className="flex-row items-center gap-2">
          <Button
            className="flex-1"
            loading={checkMutation.isPending}
            disabled={checkMutation.isPending || isUpdating}
            onPress={() => {
              if (answer.trim()) practiced();
              const sub = createDictationSubmission(
                pendingSubmissionRef.current,
                sentence.id,
                answer,
                generateIdempotencyKey,
              );
              pendingSubmissionRef.current = sub;
              checkMutation.mutate({
                sentenceId: sentence.id,
                value: answer,
                revealFull: false,
                idempotencyKey: sub.idempotencyKey,
              });
            }}
          >
            {checkMutation.isError ? t('lessons.dictation.retry') : t('lessons.dictation.check')}
          </Button>

          <IconButton
            accessibilityLabel={hasRevealedContent ? t('lessons.dictation.hideAnswer') : t('lessons.dictation.revealAnswer')}
            variant="outline"
            disabled={checkMutation.isPending || isUpdating}
            icon={<Icon icon={hasRevealedContent ? EyeOff : Eye} size={18} />}
            onPress={() => {
              if (hasRevealedContent) {
                setHideReveal(true);
                return;
              }
              if (currentSentence.attempted || cachedReveal || progressResult?.revealed || progressResult?.matched) {
                setHideReveal(false);
                return;
              }
              checkMutation.mutate({
                sentenceId: sentence.id,
                value: answer,
                revealFull: true,
              });
            }}
          />

          <Button
            variant="outline"
            disabled={checkMutation.isPending || index >= data.sentences.length - 1}
            onPress={() => changeSentence(index + 1, true)}
          >
            <Text numberOfLines={1} className="px-0.5 font-semibold text-primary">
              {t('lessons.dictation.next')}
            </Text>
          </Button>
        </View>

        {progressResult && !progressResult.matched && !hasRevealedContent ? (
          <View className="gap-1.5 rounded-xl border border-primary/25 bg-primary-subtle/50 p-3">
            <View className="flex-row items-center justify-between gap-2">
              <Text variant="caption" className="font-semibold text-primary">
                {t('lessons.dictation.hintTitle')}
              </Text>
              <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                {t('lessons.dictation.wordCounter', {
                  typed: progressResult.matchedWords,
                  total: progressResult.totalWords,
                })}
              </Text>
            </View>
            <Text className="text-base leading-6 text-foreground">
              {progressResult.matchedPrefix ? `${progressResult.matchedPrefix} ` : ''}
              {progressResult.nextHintWord ? (
                <Text
                  accessibilityRole="button"
                  onPress={() => {
                    const { nextAnswer, nextCursor } = insertWordAtCursor(
                      answer,
                      selectionRef.current,
                      progressResult.nextHintWord!,
                      1000,
                    );
                    setAnswer(nextAnswer);
                    focusInputAt(nextCursor);
                  }}
                  className="font-bold text-success"
                >
                  {progressResult.nextHintWord}
                </Text>
              ) : null}
              {progressResult.maskedTail ? (
                <Text className="text-muted-foreground">
                  {progressResult.nextHintWord ? ` ${progressResult.maskedTail}` : progressResult.maskedTail}
                </Text>
              ) : null}
            </Text>
          </View>
        ) : null}

        {hasRevealedContent ? (
          <View className="gap-1.5 rounded-xl border border-success/30 bg-success/10 p-3">
            {(progressResult?.matched || currentSentence.attempted) ? (
              <View className="flex-row items-center gap-1.5">
                <Icon icon={Check} size={14} tone="success" accessible={false} />
                <Text variant="caption" className="font-semibold text-success">
                  {t('lessons.dictation.matchedBadge')}
                </Text>
              </View>
            ) : null}
            <KaraokeSentenceText
              sentence={karaokeSentence}
              controller={controller}
              enabled={settings.karaokeHighlighting}
              textClassName="text-base font-semibold leading-6 text-foreground"
              onLookupWord={handleLookupKaraokeWord}
            />
            {displayTranslation ? (
              <Text variant="caption" className="text-muted-foreground">
                {displayTranslation}
              </Text>
            ) : null}
            {displayExpectedText ? <AskAiTrigger variant="ghost" className="self-start" context={{
              sourceType: 'lesson_sentence', excerpt: displayExpectedText,
            }} /> : null}
          </View>
        ) : null}
      </Card>

      <ContextSection
        sentence={currentSentence}
        display={display}
        tapped={tapped}
        attemptedOverride={currentSentence.attempted || hasRevealedContent}
        hideTranslation={Boolean(hasRevealedContent && displayTranslation)}
        onReveal={handleContextReveal}
        onAnnotation={handleContextAnnotation}
      />

      {data.activity.status === 'COMPLETED' || progressResult?.activityCompleted ? (
        <Badge tone="success" label={t('lessons.dictation.activityComplete')} />
      ) : null}
      {curriculumContext && progressResult?.matched && (
        progressResult.activityCompleted || data.sentences.every((sentence) => sentence.attempted)
      ) ? <CurriculumNextStepBar context={curriculumContext} /> : null}

      <Sheet
        open={sentencePickerOpen}
        onClose={handleCloseSentencePicker}
        scrollable={false}
        title={t('lessons.dictation.sentenceListLabel')}
        closeLabel={t('common:actions.close')}
      >
        <FlatList
          data={data.sentences}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          style={{ maxHeight: 360 }}
          contentContainerStyle={{ gap: 8, paddingBottom: 8 }}
          renderItem={({ item, index: rowIndex }) => {
            const isActiveRow = rowIndex === index;
            const rowRevealed = item.attempted || Boolean(revealedMap[item.id]);
            const rowText = revealedMap[item.id]?.text ?? item.expectedText ?? (item.attempted ? item.text : null);
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('lessons.seekSentence', { number: item.position + 1 })}
                onPress={() => {
                  setSentencePickerOpen(false);
                  changeSentence(rowIndex, true);
                }}
                className="gap-1.5 rounded-xl border p-3"
                style={
                  isActiveRow
                    ? { borderColor: colors.primary, backgroundColor: colors.primarySubtle }
                    : { borderColor: colors.border, backgroundColor: colors.surface }
                }
              >
                <View className="flex-row items-center justify-between gap-2">
                  <Text
                    variant="micro"
                    className={isActiveRow ? 'font-bold text-primary' : 'font-medium text-muted-foreground'}
                  >
                    {`${rowIndex + 1}. ${formatTimeMs(item.audioStartMs ?? 0)}`}
                  </Text>
                  {item.attempted ? (
                    <Icon icon={Check} size={14} tone="success" accessible={false} />
                  ) : null}
                </View>
                {rowRevealed && rowText ? (
                  <Text variant="caption" className="text-foreground">
                    {rowText}
                  </Text>
                ) : (
                  <View className="gap-1.5 pt-0.5">
                    <View className="h-2.5 w-4/5 rounded-sm bg-muted" />
                    <View className="h-2.5 w-1/2 rounded-sm bg-muted/70" />
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      </Sheet>
    </View>
  );
});
