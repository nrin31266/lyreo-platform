import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Headphones,
  ListVideo,
  Mic2,
  Pause,
  Play,
  PlayCircle,
  Repeat,
  Settings2,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react-native';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { PlaybackController } from '@/media';
import { formatTimeMs } from '@/media/types';
import { APP_ROUTES, buildLessonActivityRoute, buildLessonRoute, parseCurriculumContext } from '@/navigation/routes';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import {
  checkDictationProgress,
  completeWatchActivity,
  getLessonActivity,
  getLessonDetail,
  type LessonActivityOptions,
} from './api';
import { lessonSentencePlayRange, lessonSentenceRange, shouldShowContext } from './lesson-logic';
import { LessonMediaPlayer } from './lesson-media-player';
import { StudyDisplaySheet } from './study-display-sheet';
import { LessonWordSheet, type LessonWordSelection } from './lesson-word-sheet';
import { useKaraokeCursor } from './use-karaoke-cursor';
import type {
  DictationHintLevel,
  DictationProgressResult,
  LessonActivity,
  LessonAnnotation,
  LessonSentence,
  LessonWord,
  StudyDisplayPreferences,
} from './types';

const SPEED_CYCLE = [0.75, 1, 1.25] as const;

function countWords(value: string): number {
  const trimmed = value.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function ContextSection({
  sentence,
  display,
  tapped,
  onReveal,
  onAnnotation,
}: {
  sentence: LessonSentence;
  display: StudyDisplayPreferences;
  tapped: Set<string>;
  onReveal: (key: string) => void;
  onAnnotation: (annotation: LessonAnnotation) => void;
}) {
  const { t } = useTranslation('mobile');
  const layers = [
    { key: 'translation', label: t('lessons.context.translation'), timing: display.translation, value: sentence.translation },
    { key: 'ipa', label: t('lessons.context.ipa'), timing: display.sentenceIpa, value: sentence.ipa },
  ] as const;

  return (
    <View className="gap-3">
      {layers.map((layer) => {
        if (!layer.value || layer.timing === 'OFF') return null;
        const visible = shouldShowContext(layer.timing, { attempted: sentence.attempted, tapped: tapped.has(layer.key) });
        return visible ? (
          <Card key={layer.key} variant="subtle" className="gap-1">
            <Text variant="micro" className="font-bold uppercase tracking-wider">{layer.label}</Text>
            <Text>{layer.value}</Text>
          </Card>
        ) : layer.timing === 'TAP_TO_SHOW' ? (
          <Button key={layer.key} variant="ghost" size="sm" leftIcon={<Icon icon={Eye} size={16} />} onPress={() => onReveal(layer.key)}>
            {t('lessons.context.reveal', { layer: layer.label })}
          </Button>
        ) : null;
      })}

      {sentence.vocabulary.length > 0 && display.vocabularyNotes !== 'OFF' ? (
        shouldShowContext(display.vocabularyNotes, { attempted: sentence.attempted, tapped: tapped.has('vocabulary') }) ? (
          <Card variant="subtle" className="gap-2">
            <Text variant="micro" className="font-bold uppercase tracking-wider">{t('lessons.context.vocabulary')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {sentence.vocabulary.map((annotation, index) => (
                <Chip key={`${annotation.tokenStart}-${index}`} label={annotation.surface || annotation.label} onPress={() => onAnnotation(annotation)} />
              ))}
            </View>
          </Card>
        ) : display.vocabularyNotes === 'TAP_TO_SHOW' ? (
          <Button variant="ghost" size="sm" leftIcon={<Icon icon={Eye} size={16} />} onPress={() => onReveal('vocabulary')}>
            {t('lessons.context.reveal', { layer: t('lessons.context.vocabulary') })}
          </Button>
        ) : null
      ) : null}

      {sentence.grammar.length + sentence.notes.length > 0 && display.grammarNotes !== 'OFF' ? (
        shouldShowContext(display.grammarNotes, { attempted: sentence.attempted, tapped: tapped.has('grammar') }) ? (
          <Card variant="subtle" className="gap-2">
            <Text variant="micro" className="font-bold uppercase tracking-wider">{t('lessons.context.grammar')}</Text>
            {sentence.grammar.map((annotation, index) => (
              <View key={`${annotation.tokenStart}-${index}`} className="gap-0.5">
                <Text className="font-semibold">{annotation.label}</Text>
                <Text variant="caption">{annotation.explanation}</Text>
              </View>
            ))}
            {sentence.notes.map((note, index) => (
              <Text key={index} variant="caption">{note.text}</Text>
            ))}
          </Card>
        ) : display.grammarNotes === 'TAP_TO_SHOW' ? (
          <Button variant="ghost" size="sm" leftIcon={<Icon icon={Eye} size={16} />} onPress={() => onReveal('grammar')}>
            {t('lessons.context.reveal', { layer: t('lessons.context.grammar') })}
          </Button>
        ) : null
      ) : null}
    </View>
  );
}

const WATCH_SPEED_CYCLE = [0.75, 1, 1.25, 1.5] as const;

function nextSpeedRate(current: number): number {
  const idx = WATCH_SPEED_CYCLE.findIndex((r) => Math.abs(r - current) < 0.05);
  return idx === -1 ? 1 : (WATCH_SPEED_CYCLE[(idx + 1) % WATCH_SPEED_CYCLE.length] ?? 1);
}

const TranscriptSentenceRow = memo(function TranscriptSentenceRow({
  sentence,
  isCurrent,
  activeWordPos,
  karaoke,
  thoughtGroups,
  showIpa,
  showTranslation,
  onSentence,
  onWord,
  onLayoutY,
}: {
  sentence: LessonSentence;
  isCurrent: boolean;
  activeWordPos: number | null;
  karaoke: boolean;
  thoughtGroups: boolean;
  showIpa: boolean;
  showTranslation: boolean;
  onSentence: (sentence: LessonSentence) => void;
  onWord: (sentence: LessonSentence, word: LessonWord) => void;
  onLayoutY: (sentenceId: string, y: number) => void;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const boundaries = useMemo(
    () => (thoughtGroups ? new Set(sentence.thoughtGroups.map((group) => group.tokenEnd)) : null),
    [sentence.thoughtGroups, thoughtGroups],
  );
  const timestampLabel = formatTimeMs(sentence.audioStartMs ?? 0);
  const isHighlighted = karaoke && isCurrent;

  return (
    <View
      onLayout={(event) => onLayoutY(sentence.id, event.nativeEvent.layout.y)}
      className="flex-row items-start gap-2.5 px-3 py-2"
      style={
        isHighlighted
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
            color: isHighlighted ? colors.primary : colors.mutedForeground,
            fontWeight: isHighlighted ? '700' : '600',
          }}
        >
          {timestampLabel}
        </Text>
      </Pressable>

      <View className="min-w-0 flex-1 gap-0.5">
        {sentence.words.length > 0 ? (
          <Text
            className="w-full text-[15px] leading-[23px] text-foreground"
            style={{ fontWeight: isHighlighted ? '600' : '400' }}
          >
            {sentence.words.map((word, wordIdx) => {
              const isWordActive = isHighlighted && activeWordPos === word.position;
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
                            textDecorationLine: 'underline',
                            textDecorationColor: colors.primary,
                          }
                        : { color: colors.foreground }
                    }
                  >
                    {word.surfaceText}
                  </RNText>
                  {boundaries?.has(word.tokenEnd) ? (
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
            style={{ fontWeight: isHighlighted ? '600' : '400' }}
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
      </View>
    </View>
  );
});

function DictationPractice({
  lessonId,
  activityId,
  data,
  queryKey,
  controller,
  display,
  wordPool,
  onToggleWordPool,
  onAnnotation,
  isUpdating,
}: {
  lessonId: string;
  activityId: string;
  data: LessonActivity;
  queryKey: readonly unknown[];
  controller: PlaybackController | null;
  display: StudyDisplayPreferences;
  wordPool: boolean;
  onToggleWordPool: () => void;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
  isUpdating: boolean;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(() => {
    const firstUnattempted = data.sentences.findIndex((item) => !item.attempted);
    return Math.max(0, firstUnattempted);
  });
  const [answer, setAnswer] = useState('');
  const [progressResult, setProgressResult] = useState<DictationProgressResult | null>(null);
  const [revealedMap, setRevealedMap] = useState<Record<string, { text: string; translation?: string | null }>>({});
  const [hideReveal, setHideReveal] = useState(false);
  const [tapped, setTapped] = useState<Set<string>>(new Set());

  const sentence = data.sentences[Math.min(index, Math.max(0, data.sentences.length - 1))];
  const range = sentence ? lessonSentenceRange(sentence) : null;
  const isRepeating = Boolean(controller?.isPlaying && range && controller.loopRange?.startMs === range.startMs);
  const pausedAtEndRef = useRef(false);
  const pauseRangeRef = useRef<{ startMs: number; endMs: number } | null>(null);
  pauseRangeRef.current = range;

  useEffect(() => {
    pausedAtEndRef.current = false;
  }, [sentence?.id]);

  useEffect(() => {
    if (!controller?.isPlaying || isRepeating || !controller.subscribePosition) return;
    return controller.subscribePosition((posMs) => {
      const target = pauseRangeRef.current;
      if (!target) return;
      if (posMs < target.endMs - 60) {
        pausedAtEndRef.current = false;
        return;
      }
      if (!pausedAtEndRef.current && posMs >= target.endMs - 20) {
        pausedAtEndRef.current = true;
        void controller.pause();
      }
    });
  }, [controller, isRepeating]);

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
      setProgressResult(next);
      setHideReveal(false);
      if (next.expectedText) {
        setRevealedMap((prev) => ({
          ...prev,
          [variables.sentenceId]: { text: next.expectedText!, translation: next.translation },
        }));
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

  if (!sentence) return <Text>{t('lessons.dictation.noSentences')}</Text>;
  const currentSentence = (progressResult?.matched && progressResult.sentence)
    ? progressResult.sentence
    : sentence;
  const progress = data.sentences.length > 0 ? ((index + 1) / data.sentences.length) * 100 : 0;

  const totalWords = progressResult?.totalWords
    ?? (sentence.words.length > 0 ? sentence.words.length : countWords(sentence.expectedText ?? sentence.text));
  const typedWords = countWords(answer);
  const cachedReveal = revealedMap[sentence.id];
  const hasRevealedContent = Boolean(
    currentSentence.attempted
    || (!hideReveal && (progressResult?.revealed || progressResult?.matched || cachedReveal)),
  );
  const displayExpectedText = progressResult?.expectedText
    ?? cachedReveal?.text
    ?? currentSentence.expectedText
    ?? currentSentence.text;
  const displayTranslation = progressResult?.translation
    ?? cachedReveal?.translation
    ?? currentSentence.translation;

  const changeSentence = (nextIndex: number, autoPlay = false) => {
    if (nextIndex < 0 || nextIndex >= data.sentences.length) return;
    const targetSentence = data.sentences[nextIndex];
    const targetRange = targetSentence ? lessonSentenceRange(targetSentence) : null;
    pausedAtEndRef.current = false;
    void controller?.pause();
    controller?.clearLoopRange();
    setIndex(nextIndex);
    setAnswer('');
    setProgressResult(null);
    setHideReveal(false);
    setTapped(new Set());
    checkMutation.reset();
    if (autoPlay && targetRange && controller) {
      void Promise.resolve(controller.seekTo(targetRange.startMs)).then(() => controller.play());
    }
  };

  const togglePlayCurrent = () => {
    if (!controller || !range) return;
    if (controller.isPlaying) {
      void controller.pause();
      return;
    }
    const livePos = controller.getPositionMs?.() ?? controller.positionMs;
    if (livePos < range.startMs - 50 || livePos >= range.endMs - 80) {
      pausedAtEndRef.current = false;
      void Promise.resolve(controller.seekTo(range.startMs)).then(() => controller.play());
    } else {
      void controller.play();
    }
  };

  const toggleLoopCurrent = () => {
    if (!range || !controller) return;
    if (isRepeating) {
      void controller.pause();
      controller.clearLoopRange();
      return;
    }
    const padded = lessonSentencePlayRange(sentence) ?? range;
    controller.setLoopRange(padded);
    void Promise.resolve(controller.seekTo(padded.startMs)).then(() => controller.play());
  };

  const cycleRate = () => {
    if (!controller) return;
    const currentIdx = SPEED_CYCLE.findIndex((r) => Math.abs(r - controller.playbackRate) < 0.05);
    const nextRate = SPEED_CYCLE[(currentIdx + 1) % SPEED_CYCLE.length];
    controller.setRate(nextRate);
  };

  const rateLabel = controller ? `${Number(controller.playbackRate.toFixed(2))}x` : '1x';

  return (
    <View className="gap-3">
      <Card className="gap-2.5 border-border/70 bg-surface" padding="sm">
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={controller?.isPlaying ? t('media.pause') : t('media.play')}
              disabled={!range || !controller || controller.isLoading || Boolean(controller.error)}
              onPress={togglePlayCurrent}
              className="h-10 w-10 items-center justify-center rounded-full bg-primary disabled:opacity-40 active:opacity-85"
            >
              <Icon
                icon={controller?.isPlaying ? Pause : Play}
                size={18}
                tone="primaryForeground"
                accessible={false}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('media.speed')}
              disabled={!controller}
              onPress={cycleRate}
              className="min-h-9 items-center justify-center rounded-full border border-border bg-card px-3 py-1 disabled:opacity-40 active:opacity-80"
            >
              <Text numberOfLines={1} className="px-0.5 text-xs font-bold text-foreground">
                {rateLabel}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isRepeating ? t('lessons.dictation.stopRepeat') : t('lessons.dictation.repeatSentence')}
              disabled={!range || !controller || controller.isLoading || Boolean(controller.error)}
              onPress={toggleLoopCurrent}
              className={
                isRepeating
                  ? 'h-9 w-9 items-center justify-center rounded-full border border-primary bg-primary-subtle'
                  : 'h-9 w-9 items-center justify-center rounded-full border border-border bg-card'
              }
            >
              <Icon
                icon={Repeat}
                size={16}
                tone={isRepeating ? 'primary' : 'muted'}
                accessible={false}
              />
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('lessons.dictation.wordPoolToggle')}
              accessibilityState={{ selected: wordPool }}
              onPress={onToggleWordPool}
              className="min-h-8 items-center justify-center rounded-full border px-2.5 py-1 active:opacity-80"
              style={{
                borderColor: wordPool ? colors.primary : colors.border,
                backgroundColor: wordPool ? colors.primarySubtle : colors.surfaceElevated,
              }}
            >
              <Text
                variant="micro"
                numberOfLines={1}
                className="font-semibold"
                style={{ color: wordPool ? colors.primary : colors.mutedForeground }}
              >
                {t('lessons.dictation.wordPoolPill')}
              </Text>
            </Pressable>
          </View>

          <View className="flex-row items-center gap-2">
            {sentence.bestScore != null ? (
              <Badge tone="success" label={t('lessons.dictation.bestScore', { score: sentence.bestScore })} />
            ) : null}
            <Text variant="caption" className="font-bold text-foreground">
              {index + 1} / {data.sentences.length}
            </Text>
          </View>
        </View>

        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} />

        {!currentSentence.attempted && !isUpdating && currentSentence.text ? (
          <Text variant="caption" className="text-muted-foreground">
            {currentSentence.text}
          </Text>
        ) : null}

        {data.properNounHints && !isUpdating && sentence.properNounHints.length > 0 ? (
          <View className="flex-row flex-wrap items-center gap-1.5 rounded-xl bg-muted/60 px-3 py-2">
            <Text variant="micro" className="font-bold uppercase tracking-wider text-muted-foreground">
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
            <Text variant="micro" className="font-semibold text-muted-foreground">
              {t('lessons.dictation.wordCounter', { typed: typedWords, total: totalWords || typedWords })}
            </Text>
          </View>
          <Input
            accessibilityLabel={t('lessons.dictation.answerLabel')}
            aria-label={t('lessons.dictation.answerLabel')}
            placeholder={t('lessons.dictation.answerPlaceholder')}
            value={answer}
            onChangeText={(value) => {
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

        {!isUpdating && sentence.wordPool.length > 0 ? (
          <View className="gap-2">
            <Text variant="caption">{t('lessons.dictation.wordPool')}</Text>
            <View className="flex-row flex-wrap gap-2">
              {sentence.wordPool.map((word, wordIndex) => (
                <Chip
                  key={`${word}-${wordIndex}`}
                  label={word}
                  disabled={checkMutation.isPending}
                  onPress={() => {
                    setAnswer((current) => `${current.trim()}${current.trim() ? ' ' : ''}${word}`.slice(0, 1000));
                    if (checkMutation.isError) checkMutation.reset();
                  }}
                />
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
              checkMutation.mutate({
                sentenceId: sentence.id,
                value: answer,
                revealFull: false,
                idempotencyKey: generateIdempotencyKey(),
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
              if (hasRevealedContent && !currentSentence.attempted) {
                setHideReveal(true);
                return;
              }
              if (cachedReveal && hideReveal) {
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
              <Text variant="micro" className="font-bold uppercase tracking-wider text-primary">
                {t('lessons.dictation.hintTitle')}
              </Text>
              <Text variant="micro" className="font-semibold text-muted-foreground">
                {t('lessons.dictation.wordCounter', {
                  typed: progressResult.matchedWords,
                  total: progressResult.totalWords,
                })}
              </Text>
            </View>
            <Text className="text-base leading-6 text-foreground">
              {progressResult.matchedPrefix ? `${progressResult.matchedPrefix} ` : ''}
              {progressResult.nextHintWord ? (
                <Text className="font-bold text-success">{progressResult.nextHintWord}</Text>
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
                <Text variant="micro" className="font-bold uppercase tracking-wider text-success">
                  {t('lessons.dictation.matchedBadge')}
                </Text>
              </View>
            ) : null}
            <Text className="text-base font-semibold text-foreground">
              {displayExpectedText}
            </Text>
            {displayTranslation ? (
              <Text variant="caption" className="text-muted-foreground">
                {displayTranslation}
              </Text>
            ) : null}
          </View>
        ) : null}
      </Card>

      {currentSentence.attempted ? (
        <ContextSection
          sentence={currentSentence}
          display={display}
          tapped={tapped}
          onReveal={(key) => setTapped((current) => new Set(current).add(key))}
          onAnnotation={(annotation) => onAnnotation(currentSentence, annotation)}
        />
      ) : null}

      {data.activity.status === 'COMPLETED' || progressResult?.activityCompleted ? (
        <Badge tone="success" label={t('lessons.dictation.activityComplete')} />
      ) : null}

      <View className="gap-2">
        <Text variant="caption" className="font-semibold text-muted-foreground">
          {t('lessons.dictation.sentenceListLabel')}
        </Text>
        {data.sentences.map((item, rowIndex) => {
          const isActiveRow = rowIndex === index;
          const rowRevealed = item.attempted || Boolean(revealedMap[item.id]);
          const rowText = revealedMap[item.id]?.text ?? item.expectedText ?? (item.attempted ? item.text : null);
          return (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={t('lessons.seekSentence', { number: item.position + 1 })}
              onPress={() => changeSentence(rowIndex, true)}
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
                  {formatTimeMs(item.audioStartMs ?? 0)}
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
                  <View className="h-2.5 w-4/5 rounded-full bg-muted" />
                  <View className="h-2.5 w-1/2 rounded-full bg-muted/70" />
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function LessonActivityScreen() {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const params = useLocalSearchParams<{ lessonId: string; activityId: string; curriculumContext?: string | string[] }>();
  const lessonId = Array.isArray(params.lessonId) ? params.lessonId[0] : params.lessonId;
  const activityId = Array.isArray(params.activityId) ? params.activityId[0] : params.activityId;
  const parsedContext = useMemo(() => parseCurriculumContext(params.curriculumContext), [params.curriculumContext]);
  const curriculumContext = parsedContext?.contentType === 'LESSON' ? parsedContext : undefined;
  const sentenceIds = curriculumContext?.config?.sentenceIds;
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const preferences = useLearnerPreferences();
  const [hintLevel, setHintLevel] = useState<DictationHintLevel>('NONE');
  const [properNounOverride, setProperNounHints] = useState<boolean>();
  const properNounHints = properNounOverride ?? preferences.preferences.properNounHints;
  const [wordPool, setWordPool] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<'pauseAfterSentence' | 'continuous' | 'loopSentence'>('pauseAfterSentence');
  const [tapWordMode, setTapWordMode] = useState<'lookup' | 'seek'>('lookup');
  const [displayOverride, setDisplay] = useState<StudyDisplayPreferences>();
  const [preferenceError, setPreferenceError] = useState(false);
  const display = displayOverride ?? {
    thoughtGroups: preferences.preferences.thoughtGroups,
    karaokeHighlighting: preferences.preferences.karaokeHighlighting,
    translation: preferences.preferences.translation,
    sentenceIpa: preferences.preferences.sentenceIpa,
    vocabularyNotes: preferences.preferences.vocabularyNotes,
    grammarNotes: preferences.preferences.grammarNotes,
  };
  const [controller, setController] = useState<PlaybackController | null>(null);
  const [tapped, setTapped] = useState<Set<string>>(new Set());
  const [selectedSentenceId, setSelectedSentenceId] = useState<string>();
  const [wordSelection, setWordSelection] = useState<LessonWordSelection | null>(null);
  const completionKeyRef = useRef(generateIdempotencyKey());
  const transcriptScrollRef = useRef<ScrollView>(null);
  const sentenceOffsetsRef = useRef<Record<string, number>>({});
  const userScrolledAtRef = useRef(0);
  const lastAutoScrolledIdRef = useRef<string | null>(null);

  const detail = useQuery({
    queryKey: queryKeys.lessons.detail(lessonId),
    queryFn: ({ signal }) => getLessonDetail(client, lessonId, signal),
    enabled: Boolean(lessonId),
  });
  const activityType = detail.data?.activities.find((item) => item.id === activityId && item.enabled)?.activityType;
  const supportedActivity = activityType === 'WATCH' || activityType === 'DICTATION';
  const activityOptions = useMemo<LessonActivityOptions>(() => ({
    hintLevel: activityType === 'DICTATION' ? hintLevel : undefined,
    properNounHints: activityType === 'DICTATION' ? properNounHints : undefined,
    wordPool: activityType === 'DICTATION' ? wordPool : undefined,
    sentenceIds,
  }), [activityType, hintLevel, properNounHints, sentenceIds, wordPool]);
  const activityKey = queryKeys.lessons.activity(lessonId, activityId, activityOptions as Record<string, unknown>);
  const activity = useQuery({
    queryKey: activityKey,
    queryFn: ({ signal }) => getLessonActivity(client, lessonId, activityId, activityOptions, signal),
    enabled: Boolean(lessonId && activityId && supportedActivity),
    placeholderData: (previous, previousQuery) =>
      previous && previous.lessonId === lessonId
      && previous.activity.id === activityId
      && JSON.stringify(previousQuery?.queryKey[5] && (previousQuery.queryKey[5] as LessonActivityOptions).sentenceIds) === JSON.stringify(sentenceIds)
        ? previous : undefined,
  });
  const complete = useMutation({
    mutationFn: () => completeWatchActivity(client, lessonId, activityId, completionKeyRef.current),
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
  const publishController = useCallback((next: PlaybackController) => setController(next), []);
  const [dismissedUpgrade, setDismissedUpgrade] = useState(false);
  const openAnnotation = useCallback((sentence: LessonSentence, annotation: LessonAnnotation) => {
    setWordSelection({ sentence, annotation, term: annotation.canonicalForm || annotation.surface });
  }, []);

  const rawSentences = activity.data?.sentences;
  const stableSentences = useMemo(() => rawSentences ?? [], [rawSentences]);
  const karaokeCursor = useKaraokeCursor(
    stableSentences,
    controller,
    activityType === 'WATCH',
  );
  const activeSentence = useMemo(
    () => (karaokeCursor.activeSentenceId
      ? stableSentences.find((item) => item.id === karaokeCursor.activeSentenceId) ?? null
      : null),
    [karaokeCursor.activeSentenceId, stableSentences],
  );

  useEffect(() => {
    if (activityType !== 'WATCH' || !karaokeCursor.activeSentenceId || !controller?.isPlaying) return;
    if (lastAutoScrolledIdRef.current === karaokeCursor.activeSentenceId) return;
    if (Date.now() - userScrolledAtRef.current < 4000) return;
    const offset = sentenceOffsetsRef.current[karaokeCursor.activeSentenceId];
    if (offset == null) return;
    lastAutoScrolledIdRef.current = karaokeCursor.activeSentenceId;
    transcriptScrollRef.current?.scrollTo({ y: Math.max(0, offset - 28), animated: true });
  }, [activityType, controller?.isPlaying, karaokeCursor.activeSentenceId]);

  const handleSentenceOffset = useCallback((id: string, y: number) => {
    sentenceOffsetsRef.current[id] = y;
  }, []);

  const handleTranscriptSentencePress = useCallback(
    (item: LessonSentence) => {
      setSelectedSentenceId(item.id);
      const range = lessonSentencePlayRange(item);
      if (playbackMode === 'loopSentence' && range) {
        controller?.setLoopRange(range);
      } else {
        controller?.clearLoopRange();
      }
      const targetStart = range?.startMs ?? item.audioStartMs;
      if (targetStart != null) {
        void Promise.resolve(controller?.seekTo(targetStart)).then(() => controller?.play());
      }
    },
    [controller, playbackMode],
  );

  const handleTranscriptWordPress = useCallback(
    (item: LessonSentence, word: LessonWord) => {
      if (tapWordMode === 'seek') {
        setSelectedSentenceId(item.id);
        const range = lessonSentencePlayRange(item);
        if (pauseTargetRef.current) {
          pauseTargetRef.current = {
            sentenceId: item.id,
            startMs: range?.startMs ?? item.audioStartMs ?? 0,
            endMs: range?.endMs ?? item.audioEndMs ?? 0,
            pausedSent: false,
          };
        }
        const wordStartMs = word.startMs ?? item.audioStartMs;
        if (wordStartMs != null) {
          void Promise.resolve(controller?.seekTo(wordStartMs)).then(() => controller?.play());
        }
        return;
      }
      void controller?.pause();
      setSelectedSentenceId(item.id);
      const annotation = item.vocabulary.find(
        (entry) => entry.tokenStart < word.tokenEnd && word.tokenStart < entry.tokenEnd,
      );
      if (annotation) openAnnotation(item, annotation);
      else setWordSelection({ sentence: item, term: word.surfaceText });
    },
    [controller, openAnnotation, tapWordMode],
  );

  const sentences = stableSentences;
  const selectedSentence = sentences.find((item) => item.id === selectedSentenceId);
  const currentWatchIndex = Math.max(
    0,
    sentences.findIndex((item) => item.id === (activeSentence?.id ?? selectedSentenceId ?? sentences[0]?.id)),
  );
  const currentWatchSentence = sentences[currentWatchIndex];
  const currentWatchRange = currentWatchSentence ? lessonSentencePlayRange(currentWatchSentence) : null;
  const isLoopSentenceMode = playbackMode === 'loopSentence';
  const isWatchRepeating = Boolean(
    isLoopSentenceMode
    || (controller?.isPlaying
      && currentWatchRange
      && controller.loopRange?.startMs === currentWatchRange.startMs),
  );

  const pauseTargetRef = useRef<{
    sentenceId: string;
    startMs: number;
    endMs: number;
    pausedSent: boolean;
  } | null>(null);
  useEffect(() => {
    if (
      activityType !== 'WATCH'
      || playbackMode !== 'pauseAfterSentence'
      || !currentWatchSentence
      || !currentWatchRange
    ) {
      pauseTargetRef.current = null;
      return;
    }
    if (pauseTargetRef.current?.sentenceId !== currentWatchSentence.id) {
      pauseTargetRef.current = {
        sentenceId: currentWatchSentence.id,
        startMs: currentWatchRange.startMs,
        endMs: currentWatchRange.endMs,
        pausedSent: false,
      };
    } else {
      pauseTargetRef.current.startMs = currentWatchRange.startMs;
      pauseTargetRef.current.endMs = currentWatchRange.endMs;
    }
  }, [activityType, currentWatchRange, currentWatchSentence, playbackMode]);

  useEffect(() => {
    if (
      activityType !== 'WATCH'
      || playbackMode !== 'pauseAfterSentence'
      || !controller?.isPlaying
      || !controller.subscribePosition
    ) {
      return;
    }
    return controller.subscribePosition((posMs) => {
      const target = pauseTargetRef.current;
      if (!target) return;
      if (posMs < target.endMs - 60) {
        target.pausedSent = false;
        return;
      }
      if (!target.pausedSent && posMs >= target.endMs - 20) {
        target.pausedSent = true;
        void controller.pause();
      }
    });
  }, [activityType, controller, playbackMode]);

  if (detail.isLoading || activity.isLoading || preferences.isLoading) {
    return <Screen scroll={false} className="justify-center"><LoadingState label={t('lessons.loadingActivity')} /></Screen>;
  }
  const goBack = lessonId ? buildLessonRoute({ lessonId, curriculumContext }) : APP_ROUTES.tabs.learn;
  if (detail.isError || activity.isError || !detail.data || !activity.data || !supportedActivity) {
    const error = detail.error ?? activity.error;
    const forbidden = error instanceof ApiError && error.kind === 'forbidden' ? error : null;
    return (
      <Screen scroll={false} contentClassName="gap-3">
        <BackButton label={t('lessons.backToOverview')} fallbackHref={goBack} />
        <ErrorState message={t(forbidden ? 'lessons.lockedMessage' : activityType === 'SHADOWING' ? 'lessons.shadowingUnavailable' : 'lessons.activityLoadFailed')}
          onRetry={forbidden || (!error && !supportedActivity) ? undefined : () => {
            if (detail.isError) void detail.refetch();
            else void activity.refetch();
          }}
        />
        {forbidden ? <UpgradePromptSheet open={!dismissedUpgrade} onClose={() => setDismissedUpgrade(true)} error={forbidden} /> : null}
      </Screen>
    );
  }

  const watchCompleted = complete.isSuccess || activity.data.activity.status === 'COMPLETED';

  const libraryBack = curriculumContext ? goBack : APP_ROUTES.tabs.learn;
  const isYouTube = detail.data.sourceType === 'YOUTUBE' && Boolean(detail.data.videoId);
  const videoHeight = Math.min(248, Math.max(196, Math.round((windowWidth * 9) / 16)));
  const currentRate = controller?.playbackRate ?? 1;
  const rateLabel = `${Number(currentRate.toFixed(2))}x`;

  const jumpWatchSentence = (nextIndex: number) => {
    const target = sentences[nextIndex];
    if (!target) return;
    setSelectedSentenceId(target.id);
    const range = lessonSentencePlayRange(target);
    if (isLoopSentenceMode && range) {
      controller?.setLoopRange(range);
    } else {
      controller?.clearLoopRange();
    }
    if (pauseTargetRef.current) {
      pauseTargetRef.current = {
        sentenceId: target.id,
        startMs: range?.startMs ?? target.audioStartMs ?? 0,
        endMs: range?.endMs ?? target.audioEndMs ?? 0,
        pausedSent: false,
      };
    }
    const startMs = range?.startMs ?? target.audioStartMs;
    if (startMs != null) {
      void Promise.resolve(controller?.seekTo(startMs)).then(() => controller?.play());
    }
  };

  const navigateBack = () => {
    void controller?.pause();
    if (router.canGoBack()) router.back();
    else router.replace(libraryBack);
  };

  const youtubeTopOverlay = (
    <View pointerEvents="box-none" className="flex-row items-center justify-between gap-2 px-3 pt-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(curriculumContext ? 'lessons.backToOverview' : 'lessons.backToLibrary')}
        hitSlop={8}
        onPress={navigateBack}
        className="h-9 w-9 items-center justify-center rounded-full bg-black/60"
      >
        <Icon icon={ArrowLeft} size={18} color="white" accessible={false} />
      </Pressable>

    </View>
  );

  const liveSubtitleOverlay = activityType === 'WATCH' && display.karaokeHighlighting && activeSentence
    ? {
        text: activeSentence.text,
        translation: display.translation !== 'OFF' ? activeSentence.translation : null,
      }
    : null;

  return (
    <Screen scroll={false} edges={['top', 'bottom']} padded={false} contentWidth="full" contentClassName="flex-1 gap-1">
      {isYouTube ? (
        <>
          <LessonMediaPlayer
            lesson={detail.data}
            defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed}
            onControllerChange={publishController}
            hideBarForYouTube
            fullBleed
            videoHeight={videoHeight}
            topOverlay={youtubeTopOverlay}
            subtitleOverlay={liveSubtitleOverlay}
          />
          <View className="flex-row items-center justify-between gap-2 px-2.5 pt-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('lessons.switchModeTitle')}
              onPress={() => setModeSheetOpen(true)}
              className="min-w-0 flex-1 flex-row items-center gap-1"
            >
              <Text variant="h3" numberOfLines={1} accessibilityRole="header" className="shrink text-foreground">
                {detail.data.title}
              </Text>
              <Icon icon={ChevronDown} size={16} tone="muted" accessible={false} />
            </Pressable>
            <IconButton
              accessibilityLabel={t('lessons.display.title')}
              variant="ghost"
              size="sm"
              icon={<Icon icon={Settings2} size={18} />}
              onPress={() => setDisplayOpen(true)}
            />
          </View>
        </>
      ) : (
        <>
          <View className="flex-row items-center gap-2 px-2.5 pt-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(curriculumContext ? 'lessons.backToOverview' : 'lessons.backToLibrary')}
              hitSlop={8}
              onPress={navigateBack}
              className="h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-muted"
            >
              <Icon icon={ArrowLeft} size={20} tone="foreground" accessible={false} />
            </Pressable>
            <View className="min-w-0 flex-1">
              {curriculumContext?.sectionTitle ? (
                <Text variant="micro" numberOfLines={1} className="text-muted-foreground">
                  {curriculumContext.sectionTitle}
                </Text>
              ) : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('lessons.switchModeTitle')}
                onPress={() => setModeSheetOpen(true)}
                className="min-w-0 flex-row items-center gap-1"
              >
                <Text variant="subtitle" numberOfLines={1} accessibilityRole="header" className="shrink text-foreground">
                  {detail.data.title}
                </Text>
                <Icon icon={ChevronDown} size={15} tone="muted" accessible={false} />
              </Pressable>
            </View>
            <IconButton
              accessibilityLabel={t('lessons.display.title')}
              variant="ghost"
              size="sm"
              icon={<Icon icon={Settings2} size={18} />}
              onPress={() => setDisplayOpen(true)}
            />
          </View>

          <View className={activityType === 'DICTATION' ? undefined : 'px-2.5'}>
            <LessonMediaPlayer
              lesson={detail.data}
              defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed}
              onControllerChange={publishController}
              hideBarForYouTube
              hideBarForAudio={activityType === 'DICTATION'}
              compactBar={activityType === 'WATCH'}
            />
          </View>
        </>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="grow-0"
        contentContainerClassName="flex-row items-center gap-1.5 px-2.5 py-0.5"
      >
        {detail.data.activities
          .filter((item) => item.enabled)
          .map((item) => {
            const isCurrent = item.id === activityId;
            const unsupported = item.activityType === 'SHADOWING';
            const modeIcon = item.activityType === 'WATCH'
              ? PlayCircle
              : item.activityType === 'DICTATION'
                ? Headphones
                : Mic2;
            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                disabled={unsupported}
                onPress={() => {
                  if (unsupported || isCurrent) return;
                  void controller?.pause();
                  router.replace(
                    buildLessonActivityRoute({
                      lessonId,
                      activityId: item.id,
                      curriculumContext,
                    }),
                  );
                }}
                className="min-h-8 flex-row items-center gap-1.5 rounded-full border px-2.5 py-1"
                style={{
                  borderColor: isCurrent ? colors.primary : colors.border,
                  backgroundColor: isCurrent ? colors.primarySubtle : colors.surface,
                  opacity: unsupported ? 0.55 : 1,
                }}
              >
                <Icon
                  icon={modeIcon}
                  size={13}
                  tone={isCurrent ? 'primary' : 'muted'}
                  accessible={false}
                />
                <Text
                  numberOfLines={1}
                  style={{ color: isCurrent ? colors.primary : colors.foreground }}
                  className="text-xs font-semibold"
                >
                  {t(`lessons.tabs.${item.activityType}`)}
                </Text>
              </Pressable>
            );
          })}
      </ScrollView>

      {activityType === 'DICTATION' ? (
        <KeyboardAwareScrollView
          className="flex-1"
          bottomOffset={120}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: Math.max(insets.bottom, 24) + 16, gap: 12 }}
        >
          <DictationPractice
            key={activityId}
            lessonId={lessonId}
            activityId={activityId}
            data={activity.data}
            queryKey={activityKey}
            controller={controller}
            display={display}
            wordPool={wordPool}
            onToggleWordPool={() => setWordPool((prev) => !prev)}
            onAnnotation={openAnnotation}
            isUpdating={activity.isPlaceholderData}
          />
        </KeyboardAwareScrollView>
      ) : (
        <View className="flex-1">
          <ScrollView
            ref={transcriptScrollRef}
            className="flex-1"
            onScrollBeginDrag={() => { userScrolledAtRef.current = Date.now(); }}
            contentContainerStyle={{ paddingHorizontal: 0, paddingTop: 2, paddingBottom: 80 }}
          >
            <View>
              {sentences.map((sentence) => {
                const isCurrent = karaokeCursor.activeSentenceId === sentence.id
                  || (!karaokeCursor.activeSentenceId && selectedSentenceId === sentence.id);
                const wordPos = isCurrent ? karaokeCursor.activeWordPosition : null;
                return (
                  <TranscriptSentenceRow
                    key={sentence.id}
                    sentence={sentence}
                    isCurrent={isCurrent}
                    activeWordPos={wordPos}
                    karaoke={display.karaokeHighlighting}
                    thoughtGroups={display.thoughtGroups}
                    showIpa={display.sentenceIpa !== 'OFF'}
                    showTranslation={display.translation !== 'OFF'}
                    onSentence={handleTranscriptSentencePress}
                    onWord={handleTranscriptWordPress}
                    onLayoutY={handleSentenceOffset}
                  />
                );
              })}
            </View>

            {activityType === 'WATCH' ? (
              <View className="px-3 pt-3">
                <Button loading={complete.isPending} disabled={watchCompleted} onPress={() => complete.mutate()}>
                  {watchCompleted ? t('lessons.watch.completed') : complete.isError ? t('lessons.watch.retryComplete') : t('lessons.watch.markComplete')}
                </Button>
              </View>
            ) : null}
          </ScrollView>

          {/* Floating bottom control capsule ("panel nổi") */}
          <View
            pointerEvents="box-none"
            style={{ paddingBottom: 8 }}
            className="absolute bottom-0 left-0 right-0 flex-row items-center justify-center gap-2 px-3"
          >
            <View
              className="flex-row items-center gap-1 rounded-full border border-border px-2.5 py-1.5"
              style={{ backgroundColor: colors.surface, elevation: 6 }}
            >
              <IconButton
                accessibilityLabel={t('lessons.watch.prevSentence')}
                variant="ghost"
                size="sm"
                disabled={currentWatchIndex <= 0}
                icon={<Icon icon={SkipBack} size={17} />}
                onPress={() => jumpWatchSentence(currentWatchIndex - 1)}
              />
              <IconButton
                accessibilityLabel={t('lessons.watch.replaySentence')}
                variant={isWatchRepeating ? 'default' : 'ghost'}
                size="sm"
                disabled={!currentWatchRange || !controller}
                icon={<Icon icon={Repeat} size={16} tone={isWatchRepeating ? 'primaryForeground' : 'foreground'} />}
                onPress={() => {
                  if (!controller || !currentWatchRange) return;
                  if (isWatchRepeating) {
                    setPlaybackMode('pauseAfterSentence');
                    controller.clearLoopRange();
                    return;
                  }
                  setPlaybackMode('loopSentence');
                  controller.setLoopRange(currentWatchRange);
                  void Promise.resolve(controller.seekTo(currentWatchRange.startMs)).then(() => controller.play());
                }}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('lessons.watch.playPause')}
                disabled={!controller}
                onPress={() => {
                  if (!controller) return;
                  if (controller.isPlaying) {
                    void controller.pause();
                    return;
                  }
                  if (playbackMode === 'pauseAfterSentence' && currentWatchRange) {
                    const livePos = controller.getPositionMs?.() ?? controller.positionMs;
                    if (pauseTargetRef.current) {
                      pauseTargetRef.current.pausedSent = false;
                    }
                    if (livePos < currentWatchRange.startMs - 50 || livePos >= currentWatchRange.endMs - 80) {
                      void Promise.resolve(controller.seekTo(currentWatchRange.startMs)).then(() => controller.play());
                      return;
                    }
                  }
                  void controller.play();
                }}
                className="h-10 w-10 items-center justify-center rounded-full bg-primary disabled:opacity-40"
              >
                <Icon
                  icon={controller?.isPlaying ? Pause : Play}
                  size={18}
                  tone="primaryForeground"
                  accessible={false}
                />
              </Pressable>
              <IconButton
                accessibilityLabel={t('lessons.watch.nextSentence')}
                variant="ghost"
                size="sm"
                disabled={currentWatchIndex >= sentences.length - 1}
                icon={<Icon icon={SkipForward} size={17} />}
                onPress={() => jumpWatchSentence(currentWatchIndex + 1)}
              />
              <IconButton
                accessibilityLabel={t(playbackMode === 'continuous' ? 'lessons.watch.continuousPlayback' : 'lessons.watch.pauseAfterSentence')}
                accessibilityState={{ selected: playbackMode === 'continuous' }}
                variant={playbackMode === 'continuous' ? 'default' : 'ghost'}
                size="sm"
                disabled={!controller}
                icon={<Icon icon={ListVideo} size={16} tone={playbackMode === 'continuous' ? 'primaryForeground' : 'muted'} />}
                onPress={() => {
                  controller?.clearLoopRange();
                  setPlaybackMode((prev) => (prev === 'continuous' ? 'pauseAfterSentence' : 'continuous'));
                }}
              />
              <IconButton
                accessibilityLabel={t(tapWordMode === 'seek' ? 'lessons.watch.tapModeSeek' : 'lessons.watch.tapModeLookup')}
                accessibilityState={{ selected: tapWordMode === 'seek' }}
                variant={tapWordMode === 'seek' ? 'default' : 'ghost'}
                size="sm"
                icon={<Icon icon={tapWordMode === 'seek' ? Volume2 : BookOpen} size={16} tone={tapWordMode === 'seek' ? 'primaryForeground' : 'muted'} />}
                onPress={() => setTapWordMode((prev) => (prev === 'lookup' ? 'seek' : 'lookup'))}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('media.speedRate', { rate: currentRate })}
                disabled={!controller}
                onPress={() => controller?.setRate(nextSpeedRate(currentRate))}
                className="min-h-8 min-w-[38px] items-center justify-center rounded-full px-1.5"
              >
                <Text variant="micro" numeric className="font-bold text-primary">
                  {rateLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}

      <StudyDisplaySheet
        open={displayOpen}
        value={display}
        saving={preferences.isSaving}
        saveDisabled={preferences.isFallback}
        saveFailed={preferenceError}
        onChange={setDisplay}
        onClose={() => setDisplayOpen(false)}
        onSaveDefault={() => {
          setPreferenceError(false);
          void preferences.updatePreferences({
            ...display,
            ...(activityType === 'DICTATION' ? { properNounHints } : {}),
          }).then(() => setDisplayOpen(false)).catch(() => setPreferenceError(true));
        }}
      >
        {activityType === 'DICTATION' ? (
          <Card variant="subtle" className="gap-3">
            <Text variant="h3">{t('lessons.dictation.quickSettings')}</Text>
            <SegmentedControl
              value={hintLevel}
              accessibilityLabel={t('lessons.dictation.hintLevel')}
              options={(['NONE', 'EASY', 'MEDIUM'] as const).map((value) => ({ value, label: t(`lessons.dictation.hints.${value}`) }))}
              onValueChange={setHintLevel}
            />
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 font-semibold">{t('lessons.dictation.properNounToggle')}</Text>
              <Switch value={properNounHints} onValueChange={setProperNounHints} accessibilityLabel={t('lessons.dictation.properNounToggle')} />
            </View>
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 font-semibold">{t('lessons.dictation.wordPoolToggle')}</Text>
              <Switch value={wordPool} onValueChange={setWordPool} accessibilityLabel={t('lessons.dictation.wordPoolToggle')} />
            </View>
          </Card>
        ) : null}
      </StudyDisplaySheet>

      <Sheet
        open={modeSheetOpen}
        onClose={() => setModeSheetOpen(false)}
        title={t('lessons.switchModeTitle')}
      >
        <View className="gap-2.5 pb-2">
          {detail.data.activities
            .filter((item) => item.enabled)
            .map((item) => {
              const isCurrent = item.id === activityId;
              const unsupported = item.activityType === 'SHADOWING';
              const modeIcon = item.activityType === 'WATCH'
                ? PlayCircle
                : item.activityType === 'DICTATION'
                  ? Headphones
                  : Mic2;
              return (
                <Card
                  key={item.id}
                  padding="md"
                  className={
                    isCurrent
                      ? 'border-primary/40 bg-primary-subtle/60'
                      : unsupported
                        ? 'opacity-60'
                        : 'border-border/70'
                  }
                  onPress={
                    unsupported || isCurrent
                      ? unsupported
                        ? undefined
                        : () => setModeSheetOpen(false)
                      : () => {
                          void controller?.pause();
                          setModeSheetOpen(false);
                          router.replace(
                            buildLessonActivityRoute({
                              lessonId,
                              activityId: item.id,
                              curriculumContext,
                            }),
                          );
                        }
                  }
                >
                  <View className="flex-row items-center gap-3">
                    <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface">
                      <Icon
                        icon={modeIcon}
                        size={20}
                        tone={isCurrent ? 'primary' : unsupported ? 'muted' : 'foreground'}
                        accessible={false}
                      />
                    </View>
                    <View className="min-w-0 flex-1 gap-0.5">
                      <View className="flex-row items-center gap-2">
                        <Text variant="subtitle" className="font-bold text-foreground">
                          {t(`lessons.activities.${item.activityType}`)}
                        </Text>
                        {isCurrent ? (
                          <Badge tone="primary" label={t('lessons.currentMode')} />
                        ) : unsupported ? (
                          <Badge tone="outline" label={t('lessons.comingSoon')} />
                        ) : null}
                      </View>
                      <Text variant="caption" numberOfLines={2} className="text-muted-foreground">
                        {t(`lessons.activityDescriptions.${item.activityType}`)}
                      </Text>
                    </View>
                    {isCurrent ? (
                      <Icon icon={Check} size={18} tone="primary" accessible={false} />
                    ) : null}
                  </View>
                </Card>
              );
            })}
        </View>
      </Sheet>

      {wordSelection ? (
        <LessonWordSheet
          key={wordSelection.sentence.id + ':' + wordSelection.term}
          selection={wordSelection}
          lessonId={lessonId}
          revision={detail.data.revision}
          onClose={() => setWordSelection(null)}
        />
      ) : null}
    </Screen>
  );
}
