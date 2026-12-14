import { FlashList, type FlashListRef, type ViewToken } from '@shopify/flash-list';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { BookOpenText, CheckCircle2, ChevronDown, ChevronUp, ListVideo } from 'lucide-react-native';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text as RNText, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { AskAiTrigger } from '@/features/chat/ask-ai-trigger';
import { useTutorLauncher } from '@/features/chat/tutor-launcher';
import { generateIdempotencyKey } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { CurriculumNextStepBar } from '@/features/curriculum/curriculum-study';
import type { CurriculumContext } from '@/navigation/routes';
import type { PlaybackController } from '@/media';
import { formatTimeMs } from '@/media/types';
import { completeWatchActivity } from '../api';
import {
  InlineSentenceFootnotes,
  LessonStudyNotesSheetContent,
} from '../lesson-context-section';
import { buildAnnotatedWordRuns } from '../lesson-logic';
import { useLessonModeSettings } from '../lesson-mode-settings-store';
import { LessonTransportBar } from '../lesson-transport-bar';
import type { LessonActivity, LessonAnnotation, LessonSentence, LessonWord } from '../types';
import { useKaraokeCursor } from '../use-karaoke-cursor';
import { useLessonSentenceTransport } from '../use-lesson-sentence-transport';

const WATCH_VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 20, minimumViewTime: 80 };
const WATCH_KEY_EXTRACTOR = (item: LessonSentence) => item.id;
const WATCH_LIST_CONTENT_STYLE = { paddingTop: 4, paddingBottom: 112 } as const;

const TranscriptSentenceRow = memo(function TranscriptSentenceRow({
  sentence,
  isCurrent,
  activeWordPos,
  karaokeWords,
  thoughtGroups,
  showIpa,
  showTranslation,
  showNotes,
  onSentence,
  onWord,
  onAnnotation,
}: {
  sentence: LessonSentence;
  isCurrent: boolean;
  activeWordPos: number | null;
  karaokeWords: boolean;
  thoughtGroups: boolean;
  showIpa: boolean;
  showTranslation: boolean;
  showNotes: boolean;
  onSentence: (sentence: LessonSentence) => void;
  onWord: (sentence: LessonSentence, word: LessonWord) => void;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const boundaries = useMemo(
    () => (thoughtGroups ? new Set(sentence.thoughtGroups.map((group) => group.tokenEnd)) : null),
    [sentence.thoughtGroups, thoughtGroups],
  );
  const wordRuns = useMemo(
    () =>
      buildAnnotatedWordRuns(
        sentence.words,
        showNotes ? sentence.vocabulary : [],
        showNotes ? sentence.grammar : [],
      ),
    [sentence.grammar, sentence.vocabulary, sentence.words, showNotes],
  );
  const timestampLabel = formatTimeMs(sentence.audioStartMs ?? 0);
  const handleInlineAnnotation = useCallback(
    (annotation: LessonAnnotation) => onAnnotation(sentence, annotation),
    [onAnnotation, sentence],
  );

  return (
    <View
      className="flex-row items-start gap-2.5 px-3 py-2"
      style={
        isCurrent
          ? {
              borderLeftWidth: 3,
              borderLeftColor: colors.primary,
              backgroundColor: colors.primarySubtle,
            }
          : {
              borderLeftWidth: 3,
              borderLeftColor: 'transparent',
            }
      }
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('lessons.seekSentence', { number: sentence.position + 1 })}
        hitSlop={6}
        onPress={() => onSentence(sentence)}
        className="mt-0.5 w-11 shrink-0"
      >
        <Text
          variant="micro"
          numeric
          style={{
            color: isCurrent ? colors.primary : colors.mutedForeground,
            fontWeight: isCurrent ? '700' : '600',
          }}
        >
          {timestampLabel}
        </Text>
      </Pressable>

      <View className="min-w-0 flex-1 gap-0.5">
        {sentence.words.length > 0 ? (
          <Text
            className="w-full text-[15px] leading-[23px] text-foreground"
            style={{ fontWeight: '400' }}
          >
            {wordRuns.map((run, runIdx) => {
              const lastWord = run.words[run.words.length - 1];
              const trailingSlash = Boolean(lastWord && boundaries?.has(lastWord.tokenEnd));
              const runUnderlineColor = run.kind === 'grammar' ? colors.accent : colors.primary;

              const renderWords = run.words.map((word, wordIdx) => {
                const isWordActive = isCurrent && karaokeWords && activeWordPos === word.position;
                const innerSlash = wordIdx < run.words.length - 1 && Boolean(boundaries?.has(word.tokenEnd));
                return (
                  <Fragment key={`${sentence.id}-${word.position}`}>
                    {wordIdx > 0 ? ' ' : null}
                    <RNText
                      accessibilityRole="button"
                      accessibilityLabel={t('lessons.lookup.word', { word: word.surfaceText })}
                      onPress={() => onWord(sentence, word)}
                      style={
                        isWordActive
                          ? {
                              color: colors.primary,
                              backgroundColor: colors.surfaceElevated,
                              textDecorationLine: 'underline',
                              textDecorationColor: colors.primary,
                              borderRadius: 4,
                            }
                          : { color: colors.foreground }
                      }
                    >
                      {word.surfaceText}
                    </RNText>
                    {innerSlash ? (
                      <RNText style={{ color: colors.mutedForeground }}>{' /'}</RNText>
                    ) : null}
                  </Fragment>
                );
              });

              return (
                <Fragment key={`run-${sentence.id}-${runIdx}`}>
                  {runIdx > 0 ? ' ' : null}
                  {run.kind !== null ? (
                    <RNText
                      style={{
                        textDecorationLine: 'underline',
                        textDecorationColor: runUnderlineColor,
                      }}
                    >
                      {renderWords}
                    </RNText>
                  ) : (
                    renderWords
                  )}
                  {trailingSlash ? (
                    <RNText style={{ color: colors.mutedForeground }}>{' /'}</RNText>
                  ) : null}
                </Fragment>
              );
            })}
          </Text>
        ) : (
          <Text
            onPress={() => onSentence(sentence)}
            className="w-full text-[15px] leading-[23px] text-foreground"
            style={{ fontWeight: '400' }}
          >
            {sentence.text}
          </Text>
        )}

        {showIpa && sentence.ipa ? (
          <Text variant="micro" className="text-[12px] leading-[17px] text-muted-foreground">
            {sentence.ipa}
          </Text>
        ) : null}

        {showTranslation && sentence.translation ? (
          <Text variant="caption" className="text-[13px] leading-[18px] text-muted-foreground">
            {sentence.translation}
          </Text>
        ) : null}

        {showNotes ? (
          <InlineSentenceFootnotes
            sentence={sentence}
            onAnnotation={handleInlineAnnotation}
          />
        ) : null}
      </View>
    </View>
  );
});

export const WatchPractice = memo(function WatchPractice({
  lessonTitle,
  lessonId,
  activityId,
  data,
  controller,
  isYouTube,
  curriculumContext,
  onAnnotation,
  onLookupWord,
}: {
  lessonTitle: string;
  lessonId: string;
  activityId: string;
  data: LessonActivity;
  controller: PlaybackController | null;
  isYouTube: boolean;
  curriculumContext?: CurriculumContext;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
  onLookupWord: (sentence: LessonSentence, word: LessonWord) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { settings, patchSettings } = useLessonModeSettings('WATCH');
  const launchTutor = useTutorLauncher();

  const [selectedSentenceId, setSelectedSentenceId] = useState<string | undefined>(
    data.sentences[0]?.id,
  );
  const [isLooping, setIsLooping] = useState(false);
  const [notesSheetSentenceId, setNotesSheetSentenceId] = useState<string | null>(null);
  const [isFollowingAudio, setIsFollowingAudio] = useState(true);
  const [followDirection, setFollowDirection] = useState<'up' | 'down'>('down');
  const isFollowingAudioRef = useRef(isFollowingAudio);
  isFollowingAudioRef.current = isFollowingAudio;
  const followDirectionRef = useRef(followDirection);
  followDirectionRef.current = followDirection;
  const completionKeyRef = useRef(generateIdempotencyKey());
  const transcriptListRef = useRef<FlashListRef<LessonSentence>>(null);
  const lastAutoScrolledIdRef = useRef<string | null>(null);
  const visibleRangeRef = useRef<{ first: number; last: number }>({ first: 0, last: 0 });
  const activeIndexRef = useRef(0);

  useEffect(() => {
    setSelectedSentenceId(data.sentences[0]?.id);
    setIsLooping(false);
    setIsFollowingAudio(true);
    setFollowDirection('down');
    visibleRangeRef.current = { first: 0, last: 0 };
    lastAutoScrolledIdRef.current = null;
  }, [activityId, data.sentences, lessonId]);

  const complete = useMutation({
    mutationFn: () => completeWatchActivity(client, lessonId, activityId, completionKeyRef.current,
      curriculumContext?.practiceOnly ? undefined : curriculumContext?.itemId),
    onSuccess: async () => {
      completionKeyRef.current = generateIdempotencyKey();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.lessons.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() }),
      ]);
    },
  });

  const sentences = data.sentences;
  usePracticeActivity(activityId, controller);
  const karaokeCursor = useKaraokeCursor(sentences, controller, true);

  const playbackMode = isLooping
    ? 'loopSentence'
    : settings.autoNext
      ? 'continuous'
      : 'pauseAfterSentence';

  const handleModeChange = useCallback(
    (nextMode: 'continuous' | 'pauseAfterSentence' | 'loopSentence') => {
      if (nextMode === 'loopSentence') {
        setIsLooping(true);
      } else {
        setIsLooping(false);
        patchSettings({ autoNext: nextMode === 'continuous' });
      }
    },
    [patchSettings],
  );

  const activeIndex = useMemo(() => {
    const targetId = karaokeCursor.activeSentenceId ?? selectedSentenceId ?? sentences[0]?.id;
    const idx = sentences.findIndex((item) => item.id === targetId);
    return Math.max(0, idx);
  }, [karaokeCursor.activeSentenceId, selectedSentenceId, sentences]);
  activeIndexRef.current = activeIndex;

  useEffect(() => {
    if (karaokeCursor.activeSentenceId) {
      setSelectedSentenceId(karaokeCursor.activeSentenceId);
    }
  }, [karaokeCursor.activeSentenceId]);

  useEffect(() => {
    if (isFollowingAudio) return;
    const { first } = visibleRangeRef.current;
    const nextDir = activeIndex < first ? 'up' : 'down';
    if (nextDir !== followDirectionRef.current) {
      setFollowDirection(nextDir);
    }
  }, [activeIndex, isFollowingAudio]);

  const handleViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<LessonSentence>[] }) => {
      let minIdx = Infinity;
      let maxIdx = -1;
      for (const token of viewableItems) {
        if (typeof token.index === 'number') {
          if (token.index < minIdx) minIdx = token.index;
          if (token.index > maxIdx) maxIdx = token.index;
        }
      }
      if (maxIdx >= 0) {
        visibleRangeRef.current = { first: minIdx, last: maxIdx };
        if (!isFollowingAudioRef.current) {
          const nextDir = activeIndexRef.current < minIdx ? 'up' : 'down';
          if (nextDir !== followDirectionRef.current) {
            setFollowDirection(nextDir);
          }
        }
      }
    },
    [],
  );

  const watchTransport = useLessonSentenceTransport({
    controller,
    sentences,
    activeIndex,
    mode: playbackMode,
    resetKey: activityId,
    onModeChange: handleModeChange,
    onSelectIndex: useCallback((_, target: LessonSentence) => {
      setSelectedSentenceId(target.id);
    }, []),
  });

  const scrollToSentenceIndex = useCallback((index: number, animated = true) => {
    if (index < 0 || index >= sentences.length) return;
    try {
      transcriptListRef.current?.scrollToIndex?.({ index, animated, viewPosition: 0.25 });
    } catch {
      // Ignore layout measurement timing gaps on FlashList mount.
    }
  }, [sentences.length]);

  useEffect(() => {
    if (!isFollowingAudio || !karaokeCursor.activeSentenceId || !controller?.isPlaying) return;
    if (lastAutoScrolledIdRef.current === karaokeCursor.activeSentenceId) return;
    const idx = sentences.findIndex((item) => item.id === karaokeCursor.activeSentenceId);
    if (idx < 0) return;
    lastAutoScrolledIdRef.current = karaokeCursor.activeSentenceId;
    scrollToSentenceIndex(idx, true);
  }, [
    controller?.isPlaying,
    isFollowingAudio,
    karaokeCursor.activeSentenceId,
    scrollToSentenceIndex,
    sentences,
  ]);

  const transportRef = useRef(watchTransport);
  transportRef.current = watchTransport;
  const tapActionRef = useRef(settings.tapWordAction);
  tapActionRef.current = settings.tapWordAction;
  const onAnnotationRef = useRef(onAnnotation);
  onAnnotationRef.current = onAnnotation;
  const onLookupWordRef = useRef(onLookupWord);
  onLookupWordRef.current = onLookupWord;

  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  const handleSentencePress = useCallback((sentence: LessonSentence) => {
    const activeCtrl = controllerRef.current;
    if (!activeCtrl || activeCtrl.isLoading || activeCtrl.isAdPlaying || activeCtrl.error) return;
    setSelectedSentenceId(sentence.id);
    setIsFollowingAudio(true);
    lastAutoScrolledIdRef.current = sentence.id;
    transportRef.current.playSentence(sentence);
  }, []);

  const handleWordPress = useCallback((sentence: LessonSentence, word: LessonWord) => {
    const activeCtrl = controllerRef.current;
    if (tapActionRef.current === 'seek') {
      if (!activeCtrl || activeCtrl.isLoading || activeCtrl.isAdPlaying || activeCtrl.error) return;
      setSelectedSentenceId(sentence.id);
      setIsFollowingAudio(true);
      transportRef.current.playSentence(sentence, { seekMs: word.startMs ?? sentence.audioStartMs ?? undefined });
      return;
    }
    transportRef.current.pause();
    setSelectedSentenceId(sentence.id);
    const annotation = sentence.vocabulary.find(
      (entry) => entry.tokenStart < word.tokenEnd && word.tokenStart < entry.tokenEnd,
    );
    if (annotation) {
      onAnnotationRef.current(sentence, annotation);
    } else {
      onLookupWordRef.current(sentence, word);
    }
  }, []);

  const extraData = useMemo(
    () => ({
      activeSentenceId: karaokeCursor.activeSentenceId,
      activeWordPos: settings.karaokeHighlighting ? karaokeCursor.activeWordPosition : null,
      selectedSentenceId,
      karaokeWords: settings.karaokeHighlighting,
      thoughtGroups: settings.thoughtGroups,
      showIpa: settings.showIpa,
      showTranslation: settings.showTranslation,
      showNotes: settings.showNotes,
    }),
    [
      karaokeCursor.activeSentenceId,
      karaokeCursor.activeWordPosition,
      selectedSentenceId,
      settings.karaokeHighlighting,
      settings.showIpa,
      settings.showNotes,
      settings.showTranslation,
      settings.thoughtGroups,
    ],
  );

  const handleRowAnnotation = useCallback((targetSentence: LessonSentence, annotation: LessonAnnotation) => {
    transportRef.current.pause();
    onAnnotationRef.current(targetSentence, annotation);
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: LessonSentence }) => {
      const isCurrent = karaokeCursor.activeSentenceId === item.id
        || (!karaokeCursor.activeSentenceId && selectedSentenceId === item.id);
      const wordPos = isCurrent && settings.karaokeHighlighting ? karaokeCursor.activeWordPosition : null;
      return (
        <TranscriptSentenceRow
          sentence={item}
          isCurrent={isCurrent}
          activeWordPos={wordPos}
          karaokeWords={settings.karaokeHighlighting}
          thoughtGroups={settings.thoughtGroups}
          showIpa={settings.showIpa}
          showTranslation={settings.showTranslation}
          showNotes={settings.showNotes}
          onSentence={handleSentencePress}
          onWord={handleWordPress}
          onAnnotation={handleRowAnnotation}
        />
      );
    },
    [
      handleRowAnnotation,
      handleSentencePress,
      handleWordPress,
      karaokeCursor.activeSentenceId,
      karaokeCursor.activeWordPosition,
      selectedSentenceId,
      settings.karaokeHighlighting,
      settings.showIpa,
      settings.showNotes,
      settings.showTranslation,
      settings.thoughtGroups,
    ],
  );

  const watchCompleted = complete.isSuccess || (!curriculumContext && data.activity.status === 'COMPLETED');
  const showFollowPill = !isFollowingAudio && Boolean(karaokeCursor.activeSentenceId || selectedSentenceId);
  const showEndedBanner = Boolean(controller?.hasEnded && !watchCompleted);
  const hasAnyLessonNotes = useMemo(
    () =>
      sentences.some(
        (item) => item.vocabulary.length > 0 || item.grammar.length > 0 || item.notes.length > 0,
      ),
    [sentences],
  );
  const currentActiveSentence = sentences[activeIndex] ?? null;

  const handleResumeFollow = useCallback(() => {
    setIsFollowingAudio(true);
    const targetId = karaokeCursor.activeSentenceId ?? selectedSentenceId;
    if (!targetId) return;
    const idx = sentences.findIndex((item) => item.id === targetId);
    if (idx >= 0) {
      lastAutoScrolledIdRef.current = targetId;
      scrollToSentenceIndex(idx, true);
    }
  }, [karaokeCursor.activeSentenceId, scrollToSentenceIndex, selectedSentenceId, sentences]);

  const handlePrev = useCallback(() => {
    setIsFollowingAudio(true);
    watchTransport.jumpDelta(-1, true);
  }, [watchTransport]);

  const handleNext = useCallback(() => {
    setIsFollowingAudio(true);
    watchTransport.jumpDelta(1, true);
  }, [watchTransport]);

  const handleToggleAutoNext = useCallback(() => {
    controller?.clearLoopRange();
    setIsLooping(false);
    patchSettings({ autoNext: !settings.autoNext });
  }, [controller, patchSettings, settings.autoNext]);

  const handleScrollBeginDrag = useCallback(() => {
    if (isFollowingAudioRef.current) {
      const nextDir = activeIndexRef.current < visibleRangeRef.current.first ? 'up' : 'down';
      if (nextDir !== followDirectionRef.current) {
        followDirectionRef.current = nextDir;
        setFollowDirection(nextDir);
      }
      setIsFollowingAudio(false);
    }
  }, []);

  const mutateCompleteRef = useRef(complete.mutate);
  mutateCompleteRef.current = complete.mutate;
  const handleComplete = useCallback(() => {
    mutateCompleteRef.current();
  }, []);

  const listFooter = useMemo(
    () => (
      <View className="gap-2 px-3 pt-3">
        <Button
          loading={complete.isPending}
          disabled={watchCompleted}
          onPress={handleComplete}
        >
          {watchCompleted
            ? t('lessons.watch.completed')
            : complete.isError
              ? t('lessons.watch.retryComplete')
              : t('lessons.watch.markComplete')}
        </Button>
        {curriculumContext && complete.isSuccess ? <CurriculumNextStepBar context={curriculumContext} /> : null}
      </View>
    ),
    [complete.isError, complete.isPending, complete.isSuccess, curriculumContext, handleComplete, t, watchCompleted],
  );

  const activeNotesSentenceId = currentActiveSentence?.id ?? sentences[0]?.id ?? null;
  const handleOpenNotes = useCallback(() => {
    setNotesSheetSentenceId(activeNotesSentenceId);
  }, [activeNotesSentenceId]);

  const handleCloseNotes = useCallback(() => {
    setNotesSheetSentenceId(null);
  }, []);

  const handleSheetAnnotation = useCallback((targetSentence: LessonSentence, annotation: LessonAnnotation) => {
    setNotesSheetSentenceId(null);
    handleRowAnnotation(targetSentence, annotation);
  }, [handleRowAnnotation]);

  const transportDisabled = !controller || controller.isLoading || Boolean(controller.isAdPlaying) || Boolean(controller.error);
  const transportExtras = useMemo(
    () => (
      <>
        {hasAnyLessonNotes ? (
          <IconButton
            accessibilityLabel={t('lessons.watch.notesButton')}
            variant="ghost"
            size="xs"
            hitSlop={6}
            icon={<Icon icon={BookOpenText} size={15} tone="foreground" />}
            onPress={handleOpenNotes}
          />
        ) : null}
        <IconButton
          accessibilityLabel={t(settings.autoNext ? 'lessons.watch.continuousPlayback' : 'lessons.watch.pauseAfterSentence')}
          accessibilityState={{ selected: settings.autoNext }}
          variant={settings.autoNext ? 'default' : 'ghost'}
          size="xs"
          hitSlop={6}
          disabled={transportDisabled}
          icon={<Icon icon={ListVideo} size={15} tone={settings.autoNext ? 'primaryForeground' : 'muted'} />}
          onPress={handleToggleAutoNext}
        />
      </>
    ),
    [handleOpenNotes, handleToggleAutoNext, hasAnyLessonNotes, settings.autoNext, t, transportDisabled],
  );

  const floatingAccessoryRight = useMemo(
    () =>
      showFollowPill ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('lessons.watch.backToCurrent')}
          onPress={handleResumeFollow}
          hitSlop={6}
          className="h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface active:opacity-80"
          style={{ elevation: 5 }}
        >
          <Icon
            icon={followDirection === 'up' ? ChevronUp : ChevronDown}
            size={18}
            tone="primary"
            accessible={false}
          />
        </Pressable>
      ) : undefined,
    [followDirection, handleResumeFollow, showFollowPill, t],
  );

  return (
    <View className="flex-1">
      {launchTutor && currentActiveSentence?.text ? (
        <View className="px-2.5">
          <AskAiTrigger variant="ghost" className="self-start" context={{
            sourceType: 'lesson_sentence', title: lessonTitle, excerpt: currentActiveSentence.text,
          }} onPress={(context) => {
            transportRef.current.pause();
            launchTutor(context);
          }} />
        </View>
      ) : null}
      <FlashList
        ref={transcriptListRef}
        data={sentences}
        keyExtractor={WATCH_KEY_EXTRACTOR}
        extraData={extraData}
        drawDistance={350}
        viewabilityConfig={WATCH_VIEWABILITY_CONFIG}
        onViewableItemsChanged={handleViewableItemsChanged}
        onScrollBeginDrag={handleScrollBeginDrag}
        contentContainerStyle={WATCH_LIST_CONTENT_STYLE}
        showsVerticalScrollIndicator={false}
        renderItem={renderItem}
        ListFooterComponent={listFooter}
      />

      <View
        pointerEvents="box-none"
        style={{ paddingBottom: 8 }}
        className="absolute bottom-0 left-0 right-0 gap-2 px-3"
      >
        {showEndedBanner ? (
          <View
            className="flex-row items-center justify-between gap-2 rounded-2xl border border-success/40 bg-surface px-3 py-2"
            style={{ elevation: 4 }}
          >
            <View className="min-w-0 flex-1 flex-row items-center gap-2">
              <Icon icon={CheckCircle2} size={16} tone="success" accessible={false} />
              <Text variant="caption" numberOfLines={1} className="flex-1 font-semibold text-foreground">
                {t('lessons.watch.finishedPrompt')}
              </Text>
            </View>
            <Button
              size="xs"
              loading={complete.isPending}
              onPress={handleComplete}
            >
              {t('lessons.watch.markComplete')}
            </Button>
          </View>
        ) : null}

        <LessonTransportBar
          controller={controller}
          canPrev={activeIndex > 0}
          canNext={activeIndex < sentences.length - 1}
          hasRange={Boolean(watchTransport.currentRange)}
          isRepeating={watchTransport.isRepeating}
          onPrev={handlePrev}
          onNext={handleNext}
          onTogglePlay={watchTransport.togglePlay}
          onToggleLoop={watchTransport.toggleLoop}
          onCycleSpeed={watchTransport.cycleRate}
          showProgressStrip={!isYouTube}
          variant="floating"
          extras={transportExtras}
          floatingAccessoryRight={floatingAccessoryRight}
        />
      </View>

      <Sheet
        open={notesSheetSentenceId !== null}
        onClose={handleCloseNotes}
        scrollable={false}
        title={t('lessons.watch.notesButton')}
        closeLabel={t('common:actions.close')}
      >
        <LessonStudyNotesSheetContent
          activeSentence={sentences.find((item) => item.id === notesSheetSentenceId) ?? currentActiveSentence}
          sentences={sentences}
          onAnnotation={handleSheetAnnotation}
        />
      </Sheet>
    </View>
  );
});
