import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Eye, Settings2 } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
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
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import type { PlaybackController } from '@/media';
import { APP_ROUTES, buildLessonRoute, parseCurriculumContext } from '@/navigation/routes';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import {
  completeWatchActivity,
  getLessonActivity,
  getLessonDetail,
  submitDictationAttempt,
  type LessonActivityOptions,
} from './api';
import { activeSentenceAt, activeWordAt, createDictationSubmission, lessonSentenceRange, shouldShowContext, type DictationSubmission } from './lesson-logic';
import { LessonMediaPlayer } from './lesson-media-player';
import { StudyDisplaySheet } from './study-display-sheet';
import { LessonWordSheet, type LessonWordSelection } from './lesson-word-sheet';
import type {
  DictationAttemptResult,
  DictationHintLevel,
  LessonActivity,
  LessonAnnotation,
  LessonSentence,
  LessonWord,
  StudyDisplayPreferences,
} from './types';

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

function KaraokeTranscript({
  sentences,
  controller,
  karaoke,
  thoughtGroups,
  onSentence,
  onWord,
}: {
  sentences: LessonSentence[];
  controller: PlaybackController | null;
  karaoke: boolean;
  thoughtGroups: boolean;
  onSentence: (sentence: LessonSentence) => void;
  onWord: (sentence: LessonSentence, word: LessonWord) => void;
}) {
  const { t } = useTranslation('mobile');
  const activeSentence = controller ? activeSentenceAt(sentences, controller.positionMs) : null;
  return (
    <View className="gap-2">
      {sentences.map((sentence) => {
        const activeWord = activeSentence?.id === sentence.id && controller
          ? activeWordAt(sentence.words, controller.positionMs)
          : null;
        const boundaries = new Set(sentence.thoughtGroups.map((group) => group.tokenEnd));
        return (
          <View
            key={sentence.id}
            className={karaoke && activeSentence?.id === sentence.id ? 'rounded-xl bg-primary-subtle p-3' : 'rounded-xl bg-muted p-3'}
          >
            <Button variant="ghost" size="xs" onPress={() => onSentence(sentence)}>{t('lessons.seekSentence', { number: sentence.position + 1 })}</Button>
            <View className="flex-row flex-wrap gap-x-1 gap-y-1">
              {sentence.words.length > 0 ? sentence.words.map((word) => (
                <View key={`${sentence.id}-${word.position}`} className="flex-row items-center">
                  <Pressable accessibilityRole="button" accessibilityLabel={t('lessons.lookup.word', { word: word.surfaceText })} className="min-h-11 justify-center px-1" onPress={() => onWord(sentence, word)}>
                    <Text className={karaoke && activeWord?.position === word.position ? 'font-bold text-primary' : undefined}>
                      {word.surfaceText}
                    </Text>
                  </Pressable>
                  {thoughtGroups && boundaries.has(word.tokenEnd) ? <Text className="px-1 text-muted-foreground">/</Text> : null}
                </View>
              )) : <Text>{sentence.text}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

function DictationPractice({
  lessonId,
  activityId,
  data,
  queryKey,
  controller,
  display,
  onAnnotation,
  isUpdating,
}: {
  lessonId: string;
  activityId: string;
  data: LessonActivity;
  queryKey: readonly unknown[];
  controller: PlaybackController | null;
  display: StudyDisplayPreferences;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
  isUpdating: boolean;
}) {
  const { t } = useTranslation('mobile');
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [index, setIndex] = useState(() => {
    const firstUnattempted = data.sentences.findIndex((item) => !item.attempted);
    return Math.max(0, firstUnattempted);
  });
  const [answer, setAnswer] = useState('');
  const [result, setResult] = useState<DictationAttemptResult | null>(null);
  const [tapped, setTapped] = useState<Set<string>>(new Set());
  const pendingSubmission = useRef<DictationSubmission | null>(null);
  const sentence = data.sentences[Math.min(index, Math.max(0, data.sentences.length - 1))];
  const mutation = useMutation({
    mutationFn: ({ sentenceId, answer, idempotencyKey }: DictationSubmission) =>
      submitDictationAttempt(client, lessonId, activityId, sentenceId, answer, idempotencyKey),
    onSuccess: async (next) => {
      setResult(next);
      pendingSubmission.current = null;
      queryClient.setQueryData<LessonActivity>(queryKey, (current) => current ? {
        ...current,
        activity: {
          ...current.activity,
          completedItems: next.completedItems,
          totalItems: next.totalItems,
          status: next.activityCompleted ? 'COMPLETED' : current.activity.status === 'COMPLETED' ? 'COMPLETED' : 'IN_PROGRESS',
          bestScore: Math.max(current.activity.bestScore ?? 0, next.serverScore),
        },
        sentences: current.sentences.map((item) => item.id === next.sentence.id ? next.sentence : item),
      } : current);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.lessons.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() }),
      ]);
    },
  });

  if (!sentence) return <Text>{t('lessons.dictation.noSentences')}</Text>;
  const currentSentence = result?.sentence ?? sentence;
  const range = lessonSentenceRange(sentence);
  const isRepeating = controller?.isPlaying && controller.loopRange?.startMs === range?.startMs;
  const progress = data.sentences.length > 0 ? ((index + 1) / data.sentences.length) * 100 : 0;
  const changeSentence = (nextIndex: number) => {
    void controller?.pause();
    controller?.clearLoopRange();
    setIndex(nextIndex);
    setAnswer('');
    setResult(null);
    setTapped(new Set());
    mutation.reset();
  };

  return (
    <View className="gap-4">
      <View className="gap-1.5">
        <View className="flex-row justify-between gap-2">
          <Text variant="caption">{t('lessons.dictation.sentenceProgress', { current: index + 1, total: data.sentences.length })}</Text>
          {sentence.bestScore != null ? <Badge tone="success" label={t('lessons.dictation.bestScore', { score: sentence.bestScore })} /> : null}
        </View>
        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} />
      </View>

      <Button variant="outline" disabled={!range || !controller || controller.isLoading || Boolean(controller.error)} onPress={() => {
        if (!range || !controller) return;
        if (isRepeating) {
          void controller.pause();
          controller.clearLoopRange();
          return;
        }
        controller.setLoopRange(range);
        void Promise.resolve(controller.seekTo(range.startMs)).then(() => controller.play());
      }}>
        {isRepeating ? t('lessons.dictation.stopRepeat') : t('lessons.dictation.repeatSentence')}
      </Button>
      {!currentSentence.attempted && !isUpdating ? (
        <Card variant="subtle"><Text>{currentSentence.text}</Text></Card>
      ) : null}

      {data.properNounHints && !isUpdating && sentence.properNounHints.length > 0 ? (
        <Card variant="subtle" className="gap-1">
          <Text variant="micro" className="font-bold uppercase tracking-wider">{t('lessons.dictation.properNouns')}</Text>
          <Text>{sentence.properNounHints.map((hint) => hint.surfaceText).join(' · ')}</Text>
        </Card>
      ) : null}

      <Input
        label={t('lessons.dictation.answerLabel')}
        placeholder={t('lessons.dictation.answerPlaceholder')}
        value={answer}
        onChangeText={(value) => {
          setAnswer(value);
          setResult(null);
          if (mutation.isError) mutation.reset();
        }}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        editable={!mutation.isPending}
        maxLength={1000}
        multiline
        className="min-h-24"
        textAlignVertical="top"
        error={mutation.isError ? t('lessons.dictation.submitFailed') : undefined}
      />

      {!isUpdating && sentence.wordPool.length > 0 ? (
        <View className="gap-2">
          <Text variant="caption">{t('lessons.dictation.wordPool')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {sentence.wordPool.map((word, wordIndex) => (
              <Chip key={`${word}-${wordIndex}`} label={word} disabled={mutation.isPending} onPress={() => {
                setAnswer((current) => `${current.trim()}${current.trim() ? ' ' : ''}${word}`.slice(0, 1000));
                setResult(null);
                if (mutation.isError) mutation.reset();
              }} />
            ))}
          </View>
        </View>
      ) : null}

      <Button loading={mutation.isPending} disabled={!answer.trim() || Boolean(result) || mutation.isPending || isUpdating} onPress={() => {
        const submission = createDictationSubmission(pendingSubmission.current, sentence.id, answer, generateIdempotencyKey);
        pendingSubmission.current = submission;
        mutation.mutate(submission);
      }}>
        {mutation.isError ? t('lessons.dictation.retry') : t('lessons.dictation.check')}
      </Button>

      {result ? (
        <Card className="gap-3" padding="lg">
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="h2">{t('lessons.dictation.result')}</Text>
            <Badge tone="primary" label={t('lessons.dictation.score', { score: result.serverScore })} />
          </View>
          <View className="flex-row flex-wrap gap-1">
            {result.diff.map((operation, operationIndex) => (
              <Text
                key={`${operationIndex}-${operation.expected}-${operation.actual}`}
                className={operation.operation === 'MATCH' ? 'text-success' : operation.operation === 'INSERT' ? 'text-warning' : 'text-destructive'}
              >
                {operation.actual ?? operation.expected}
              </Text>
            ))}
          </View>
          <Text variant="caption">{t('lessons.dictation.expected', { text: result.expectedText })}</Text>
          <Button variant="ghost" size="sm" onPress={() => setResult(null)}>{t('lessons.dictation.tryAgain')}</Button>
        </Card>
      ) : null}
      {currentSentence.attempted ? (
        <ContextSection sentence={currentSentence} display={display} tapped={tapped} onReveal={(key) => setTapped((current) => new Set(current).add(key))} onAnnotation={(annotation) => onAnnotation(currentSentence, annotation)} />
      ) : null}
      {data.activity.status === 'COMPLETED' || result?.activityCompleted ? (
        <Badge tone="success" label={t('lessons.dictation.activityComplete')} />
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {index > 0 ? (
          <Button variant="outline" disabled={mutation.isPending} onPress={() => changeSentence(index - 1)}>{t('lessons.dictation.previous')}</Button>
        ) : null}
        {index < data.sentences.length - 1 && currentSentence.attempted ? (
          <Button variant="outline" disabled={mutation.isPending} onPress={() => changeSentence(index + 1)}>{t('lessons.dictation.next')}</Button>
        ) : null}
      </View>
    </View>
  );
}

export function LessonActivityScreen() {
  const { t } = useTranslation('mobile');
  const params = useLocalSearchParams<{ lessonId: string; activityId: string; curriculumContext?: string | string[] }>();
  const lessonId = Array.isArray(params.lessonId) ? params.lessonId[0] : params.lessonId;
  const activityId = Array.isArray(params.activityId) ? params.activityId[0] : params.activityId;
  const parsedContext = useMemo(() => parseCurriculumContext(params.curriculumContext), [params.curriculumContext]);
  const curriculumContext = parsedContext?.contentType === 'LESSON' ? parsedContext : undefined;
  const sentenceIds = curriculumContext?.config?.sentenceIds;
  const client = useApiClient();
  const queryClient = useQueryClient();
  const preferences = useLearnerPreferences();
  const [hintLevel, setHintLevel] = useState<DictationHintLevel>('NONE');
  const [properNounOverride, setProperNounHints] = useState<boolean>();
  const properNounHints = properNounOverride ?? preferences.preferences.properNounHints;
  const [wordPool, setWordPool] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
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
  const openAnnotation = (sentence: LessonSentence, annotation: LessonAnnotation) => {
    setWordSelection({ sentence, annotation, term: annotation.canonicalForm || annotation.surface });
  };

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

  const activeSentence = controller ? activeSentenceAt(activity.data.sentences, controller.positionMs) : null;
  const selectedSentence = activity.data.sentences.find((item) => item.id === selectedSentenceId);
  const contextSentence = (controller?.isPlaying ? activeSentence ?? selectedSentence : selectedSentence ?? activeSentence)
    ?? activity.data.sentences[0];
  const watchCompleted = complete.isSuccess || activity.data.activity.status === 'COMPLETED';

  return (
    <Screen keyboardAware contentClassName="gap-4">
      <View className="flex-row items-center justify-between gap-2">
        <BackButton label={t('lessons.backToOverview')} fallbackHref={goBack} />
        <IconButton
          accessibilityLabel={t('lessons.display.title')}
          variant="outline"
          icon={<Icon icon={Settings2} size={18} />}
          onPress={() => setDisplayOpen(true)}
        />
      </View>
      {curriculumContext?.sectionTitle ? <Text variant="caption">{curriculumContext.sectionTitle}</Text> : null}
      <View className="gap-1">
        <Text variant="eyebrow">{t(`lessons.activities.${activityType}`)}</Text>
        <Text variant="display" accessibilityRole="header">{detail.data.title}</Text>
      </View>

      <LessonMediaPlayer lesson={detail.data} defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed} onControllerChange={publishController} />

      {activityType === 'DICTATION' ? (
        <DictationPractice key={activityId} lessonId={lessonId} activityId={activityId} data={activity.data} queryKey={activityKey} controller={controller} display={display} onAnnotation={openAnnotation} isUpdating={activity.isPlaceholderData} />
      ) : (
        <>
          <KaraokeTranscript
            sentences={activity.data.sentences}
            controller={controller}
            karaoke={display.karaokeHighlighting}
            thoughtGroups={display.thoughtGroups}
            onSentence={(sentence) => {
              setSelectedSentenceId(sentence.id);
              controller?.clearLoopRange();
              if (sentence.audioStartMs != null) void controller?.seekTo(sentence.audioStartMs);
            }}
            onWord={(sentence, word) => {
              void controller?.pause();
              setSelectedSentenceId(sentence.id);
              const annotation = sentence.vocabulary.find((item) => item.tokenStart < word.tokenEnd && word.tokenStart < item.tokenEnd);
              if (annotation) openAnnotation(sentence, annotation);
              else setWordSelection({ sentence, term: word.surfaceText });
            }}
          />
          {contextSentence ? (
            <ContextSection
              sentence={watchCompleted ? { ...contextSentence, attempted: true } : contextSentence}
              display={display}
              tapped={new Set([...tapped].filter((key) => key.startsWith(contextSentence.id + ':')).map((key) => key.slice(contextSentence.id.length + 1)))}
              onReveal={(key) => setTapped((current) => new Set(current).add(contextSentence.id + ':' + key))}
              onAnnotation={(item) => openAnnotation(contextSentence, item)}
            />
          ) : null}
          {activityType === 'WATCH' ? (
            <Button loading={complete.isPending} disabled={watchCompleted} onPress={() => complete.mutate()}>
              {watchCompleted ? t('lessons.watch.completed') : complete.isError ? t('lessons.watch.retryComplete') : t('lessons.watch.markComplete')}
            </Button>
          ) : null}
        </>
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
      {wordSelection ? (
        <LessonWordSheet key={wordSelection.sentence.id + ':' + wordSelection.term} selection={wordSelection} lessonId={lessonId} revision={detail.data.revision} onClose={() => setWordSelection(null)} />
      ) : null}
    </Screen>
  );
}
