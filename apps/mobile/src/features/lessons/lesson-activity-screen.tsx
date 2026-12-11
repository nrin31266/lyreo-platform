import { FlashList, type FlashListRef } from '@shopify/flash-list';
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
  PlayCircle,
  Settings2,
  Volume2,
} from 'lucide-react-native';
import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text as RNText, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CurriculumNextStepBar, CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import type { CurriculumContext } from '@/navigation/routes';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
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
import { APP_ROUTES, buildCurriculumPathRoute, buildLessonActivityRoute, buildLessonRoute, parseCurriculumContext } from '@/navigation/routes';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import {
  checkDictationProgress,
  completeWatchActivity,
  getLessonActivity,
  getLessonDetail,
  type LessonActivityOptions,
} from './api';
import { createDictationSubmission, type DictationSubmission, shouldShowContext } from './lesson-logic';
import { LessonMediaPlayer } from './lesson-media-player';
import { LessonTransportBar } from './lesson-transport-bar';
import { StudyDisplaySheet } from './study-display-sheet';
import { LessonWordSheet, type LessonWordSelection } from './lesson-word-sheet';
import { useKaraokeCursor } from './use-karaoke-cursor';
import { type LessonTransportMode, useLessonSentenceTransport } from './use-lesson-sentence-transport';
import type {
  DictationHintLevel,
  DictationProgressResult,
  LessonActivity,
  LessonAnnotation,
  LessonSentence,
  LessonWord,
  StudyDisplayPreferences,
} from './types';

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
            <Text variant="caption" className="font-semibold text-muted-foreground">{layer.label}</Text>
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
            <Text variant="caption" className="font-semibold text-muted-foreground">{t('lessons.context.vocabulary')}</Text>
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
            <Text variant="caption" className="font-semibold text-muted-foreground">{t('lessons.context.grammar')}</Text>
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
            style={{ fontWeight: '400' }}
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
  curriculumContext,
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
  curriculumContext?: CurriculumContext;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(() => {
    const firstUnattempted = data.sentences.findIndex((item) => !item.attempted);
    return Math.max(0, firstUnattempted);
  });
  const [sentencePickerOpen, setSentencePickerOpen] = useState(false);
  const [playbackMode, setPlaybackMode] = useState<LessonTransportMode>('pauseAfterSentence');
  const [answer, setAnswer] = useState('');
  const [progressResult, setProgressResult] = useState<DictationProgressResult | null>(null);
  const [revealedMap, setRevealedMap] = useState<Record<string, { text: string; translation?: string | null }>>({});
  const [hideReveal, setHideReveal] = useState(false);
  const [tapped, setTapped] = useState<Set<string>>(new Set());

  const sentence = data.sentences[Math.min(index, Math.max(0, data.sentences.length - 1))];
  const activeSentenceIdRef = useRef<string | undefined>(sentence?.id);
  activeSentenceIdRef.current = sentence?.id;
  const pendingSubmissionRef = useRef<DictationSubmission | null>(null);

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
  }, [checkMutation]);

  const transport = useLessonSentenceTransport({
    controller,
    sentences: data.sentences,
    activeIndex: index,
    mode: playbackMode,
    resetKey: activityId,
    onModeChange: setPlaybackMode,
    onSelectIndex: (nextIndex) => resetSentenceUi(nextIndex),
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
  const hasRevealedContent = !hideReveal && Boolean(
    currentSentence.attempted
    || progressResult?.revealed
    || progressResult?.matched
    || cachedReveal,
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
    const target = data.sentences[nextIndex];
    if (!target) return;
    resetSentenceUi(nextIndex);
    if (autoPlay) {
      transport.playSentence(target);
    } else {
      transport.pause();
    }
  };

  return (
    <View className="gap-3">
      <LessonTransportBar
        controller={controller}
        canPrev={index > 0}
        canNext={index < data.sentences.length - 1}
        hasRange={Boolean(transport.currentRange)}
        isRepeating={transport.isRepeating}
        onPrev={() => transport.jumpDelta(-1, true)}
        onNext={() => transport.jumpDelta(1, true)}
        onTogglePlay={transport.togglePlay}
        onToggleLoop={transport.toggleLoop}
        onCycleSpeed={transport.cycleRate}
        variant="docked"
        extras={(
          <>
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
            {sentence.bestScore != null ? (
              <Badge tone="success" label={t('lessons.dictation.bestScore', { score: sentence.bestScore })} />
            ) : null}
            <Text variant="caption" numeric className="pl-0.5 font-bold text-foreground">
              {index + 1}/{data.sentences.length}
            </Text>
          </>
        )}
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
                <Text variant="caption" className="font-semibold text-success">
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
      {curriculumContext && progressResult?.matched && (
        progressResult.activityCompleted || data.sentences.every(item => item.attempted)
      ) ? <CurriculumNextStepBar context={curriculumContext} /> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('lessons.dictation.sentenceListLabel')}
        onPress={() => setSentencePickerOpen(true)}
        className="min-h-11 flex-row items-center justify-between gap-2 rounded-xl border border-border/70 bg-surface px-3.5 py-2.5 active:opacity-80"
      >
        <View className="flex-row items-center gap-2">
          <Icon icon={ListVideo} size={16} tone="muted" accessible={false} />
          <Text variant="caption" className="font-semibold text-foreground">
            {t('lessons.dictation.sentenceListLabel')}
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <Text variant="caption" numeric className="font-semibold text-primary">
            {`${index + 1} / ${data.sentences.length}`}
          </Text>
          <Icon icon={ChevronDown} size="inline" tone="muted" accessible={false} />
        </View>
      </Pressable>

      <Sheet
        open={sentencePickerOpen}
        onClose={() => setSentencePickerOpen(false)}
        scrollable={false}
        title={t('lessons.dictation.sentenceListLabel')}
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
                    <View className="h-2.5 w-4/5 rounded-full bg-muted" />
                    <View className="h-2.5 w-1/2 rounded-full bg-muted/70" />
                  </View>
                )}
              </Pressable>
            );
          }}
        />
      </Sheet>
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
  const hasLessonContext = parsedContext?.contentType === 'LESSON';
  const curriculumContext = hasLessonContext ? parsedContext : undefined;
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
  const [playbackMode, setPlaybackMode] = useState<LessonTransportMode>('pauseAfterSentence');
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
  const [selectedSentenceId, setSelectedSentenceId] = useState<string>();
  const [wordSelection, setWordSelection] = useState<LessonWordSelection | null>(null);
  const completionKeyRef = useRef(generateIdempotencyKey());
  const transcriptListRef = useRef<FlashListRef<LessonSentence>>(null);
  const userScrolledAtRef = useRef(0);
  const lastAutoScrolledIdRef = useRef<string | null>(null);

  useEffect(() => {
    setSelectedSentenceId(undefined);
    setWordSelection(null);
    setPlaybackMode('pauseAfterSentence');
    lastAutoScrolledIdRef.current = null;
    userScrolledAtRef.current = 0;
  }, [activityId, lessonId]);

  const detail = useQuery({
    queryKey: queryKeys.lessons.detail(lessonId),
    queryFn: ({ signal }) => getLessonDetail(client, lessonId, signal),
    enabled: Boolean(lessonId),
  });
  const matchedActivity = detail.data?.activities.find((item) => item.id === activityId);
  const activityType = matchedActivity?.activityType;
  const supportedActivity = Boolean(matchedActivity?.enabled) && (activityType === 'WATCH' || activityType === 'DICTATION');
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
    mutationFn: () => completeWatchActivity(client, lessonId, activityId, completionKeyRef.current, curriculumContext?.itemId),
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
    const activeIdx = stableSentences.findIndex((item) => item.id === karaokeCursor.activeSentenceId);
    if (activeIdx < 0) return;
    lastAutoScrolledIdRef.current = karaokeCursor.activeSentenceId;
    try {
      transcriptListRef.current?.scrollToIndex?.({ index: activeIdx, animated: true, viewPosition: 0.25 });
    } catch {
      // Ignore layout measurement timing gaps on FlashList mount.
    }
  }, [activityType, controller?.isPlaying, karaokeCursor.activeSentenceId, stableSentences]);

  const sentences = stableSentences;
  const currentWatchIndex = Math.max(
    0,
    sentences.findIndex((item) => item.id === (activeSentence?.id ?? selectedSentenceId ?? sentences[0]?.id)),
  );
  const watchTransport = useLessonSentenceTransport({
    controller: activityType === 'WATCH' ? controller : null,
    sentences,
    activeIndex: currentWatchIndex,
    mode: playbackMode,
    resetKey: activityId,
    onModeChange: setPlaybackMode,
    onSelectIndex: (_, target) => setSelectedSentenceId(target.id),
  });

  const handleTranscriptSentencePress = useCallback(
    (item: LessonSentence) => {
      setSelectedSentenceId(item.id);
      watchTransport.playSentence(item);
    },
    [watchTransport],
  );

  const handleTranscriptWordPress = useCallback(
    (item: LessonSentence, word: LessonWord) => {
      if (tapWordMode === 'seek') {
        setSelectedSentenceId(item.id);
        watchTransport.playSentence(item, { seekMs: word.startMs ?? item.audioStartMs ?? undefined });
        return;
      }
      watchTransport.pause();
      setSelectedSentenceId(item.id);
      const annotation = item.vocabulary.find(
        (entry) => entry.tokenStart < word.tokenEnd && word.tokenStart < entry.tokenEnd,
      );
      if (annotation) openAnnotation(item, annotation);
      else setWordSelection({ sentence: item, term: word.surfaceText });
    },
    [openAnnotation, tapWordMode, watchTransport],
  );

  if (detail.isLoading || activity.isLoading || preferences.isLoading) {
    return <Screen scroll={false} className="justify-center"><LoadingState label={t('lessons.loadingActivity')} /></Screen>;
  }
  const goBack = lessonId ? buildLessonRoute({ lessonId, curriculumContext }) : APP_ROUTES.tabs.learn;
  if (activityType === 'SHADOWING' && !detail.isError) {
    return (
      <Screen>
        <BackButton label={t('lessons.backToOverview')} fallbackHref={goBack} />
        {curriculumContext ? <CurriculumStudyBanner context={curriculumContext} /> : null}
        <EmptyState title={t('lessons.activities.SHADOWING')} message={t('lessons.shadowingUnavailable')}
          icon={<Icon icon={Mic2} tone="muted" />}
          action={curriculumContext ? (
            <Button variant="outline" onPress={() => router.dismissTo(buildCurriculumPathRoute(curriculumContext.pathId))}>
              {t('curriculum.returnToPath')}
            </Button>
          ) : undefined}
        />
      </Screen>
    );
  }
  if (detail.isError || activity.isError || !detail.data || !activity.data || !supportedActivity) {
    const error = detail.error ?? activity.error;
    const forbidden = error instanceof ApiError && error.kind === 'forbidden' ? error : null;
    return (
      <Screen scroll={false} contentClassName="gap-3">
        <BackButton label={t('lessons.backToOverview')} fallbackHref={goBack} />
        <ErrorState message={t(forbidden ? 'lessons.lockedMessage' : 'lessons.activityLoadFailed')}
          onRetry={forbidden || (!error && !supportedActivity) ? undefined : () => {
            if (detail.isError) void detail.refetch();
            else void activity.refetch();
          }}
        />
        {forbidden ? <UpgradePromptSheet open={!dismissedUpgrade} onClose={() => setDismissedUpgrade(true)} error={forbidden} /> : null}
      </Screen>
    );
  }

  const watchCompleted = complete.isSuccess || (!curriculumContext && activity.data.activity.status === 'COMPLETED');

  const libraryBack = curriculumContext ? goBack : APP_ROUTES.tabs.learn;
  const isYouTube = detail.data.sourceType === 'YOUTUBE' && Boolean(detail.data.videoId);
  const baseVideoHeight = Math.min(248, Math.max(196, Math.round((windowWidth * 9) / 16)));
  const videoHeight = activityType === 'DICTATION' ? Math.min(184, baseVideoHeight) : baseVideoHeight;

  const navigateBack = () => {
    watchTransport.pause();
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

          <View className="px-2.5">
            <LessonMediaPlayer
              lesson={detail.data}
              defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed}
              onControllerChange={publishController}
              hideBarForYouTube
              hideBarForAudio
              compactBar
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
                  controller?.clearLoopRange();
                  void controller?.pause();
                  router.replace(
                    buildLessonActivityRoute({
                      lessonId,
                      activityId: item.id,
                      curriculumContext: curriculumContext?.config?.activityType && curriculumContext.config.activityType !== item.activityType
                        ? undefined : curriculumContext,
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

      {curriculumContext ? <View className="px-2.5"><CurriculumStudyBanner context={curriculumContext} /></View> : null}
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
            curriculumContext={curriculumContext}
          />
        </KeyboardAwareScrollView>
      ) : (
        <View className="flex-1">
          <FlashList
            ref={transcriptListRef}
            data={sentences}
            keyExtractor={(item) => item.id}
            extraData={{
              activeSentenceId: karaokeCursor.activeSentenceId,
              activeWordPos: karaokeCursor.activeWordPosition,
              selectedSentenceId,
              karaoke: display.karaokeHighlighting,
              thoughtGroups: display.thoughtGroups,
              showIpa: display.sentenceIpa !== 'OFF',
              showTranslation: display.translation !== 'OFF',
            }}
            onScrollBeginDrag={() => { userScrolledAtRef.current = Date.now(); }}
            contentContainerStyle={{ paddingTop: 2, paddingBottom: 96 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item: sentence }) => {
              const isCurrent = karaokeCursor.activeSentenceId === sentence.id
                || (!karaokeCursor.activeSentenceId && selectedSentenceId === sentence.id);
              const wordPos = isCurrent ? karaokeCursor.activeWordPosition : null;
              return (
                <TranscriptSentenceRow
                  sentence={sentence}
                  isCurrent={isCurrent}
                  activeWordPos={wordPos}
                  karaoke={display.karaokeHighlighting}
                  thoughtGroups={display.thoughtGroups}
                  showIpa={display.sentenceIpa !== 'OFF'}
                  showTranslation={display.translation !== 'OFF'}
                  onSentence={handleTranscriptSentencePress}
                  onWord={handleTranscriptWordPress}
                />
              );
            }}
            ListFooterComponent={
              activityType === 'WATCH' ? (
                <View className="gap-2 px-3 pt-3">
                  <Button loading={complete.isPending} disabled={watchCompleted} onPress={() => complete.mutate()}>
                    {watchCompleted ? t('lessons.watch.completed') : complete.isError ? t('lessons.watch.retryComplete') : t('lessons.watch.markComplete')}
                  </Button>
                  {curriculumContext && complete.isSuccess ? <CurriculumNextStepBar context={curriculumContext} /> : null}
                </View>
              ) : null
            }
          />

          {/* Unified bottom control capsule shared with Dictation/Shadowing */}
          <View
            pointerEvents="box-none"
            style={{ paddingBottom: 8 }}
            className="absolute bottom-0 left-0 right-0 px-3"
          >
            <LessonTransportBar
              controller={controller}
              canPrev={currentWatchIndex > 0}
              canNext={currentWatchIndex < sentences.length - 1}
              hasRange={Boolean(watchTransport.currentRange)}
              isRepeating={watchTransport.isRepeating}
              onPrev={() => watchTransport.jumpDelta(-1, true)}
              onNext={() => watchTransport.jumpDelta(1, true)}
              onTogglePlay={watchTransport.togglePlay}
              onToggleLoop={watchTransport.toggleLoop}
              onCycleSpeed={watchTransport.cycleRate}
              showProgressStrip={!isYouTube}
              variant="floating"
              extras={(
                <>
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
                </>
              )}
            />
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
                          controller?.clearLoopRange();
                          void controller?.pause();
                          setModeSheetOpen(false);
                          router.replace(
                            buildLessonActivityRoute({
                              lessonId,
                              activityId: item.id,
                              curriculumContext: curriculumContext?.config?.activityType && curriculumContext.config.activityType !== item.activityType
                                ? undefined : curriculumContext,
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
