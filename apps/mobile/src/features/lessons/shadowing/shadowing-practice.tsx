import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import {
  AlertCircle,
  AlertTriangle,
  AudioLines,
  Award,
  Check,
  ChevronDown,
  History,
  Info,
  ListVideo,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { CurriculumNextStepBar } from '@/features/curriculum/curriculum-study';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { type PlaybackController, formatTimeMs } from '@/media/types';
import { type AudioRecorderController, useAudioRecorder } from '@/media/use-audio-recorder';
import type { CurriculumContext } from '@/navigation/routes';
import { KaraokeSentenceText } from '../components/karaoke-sentence-text';
import { ContextSection } from '../lesson-context-section';
import {
  toStudyDisplayPreferences,
  useLessonModeSettings,
} from '../lesson-mode-settings-store';
import type { LessonActivity, LessonAnnotation, LessonSentence } from '../types';
import { type LessonTransportMode, useLessonSentenceTransport } from '../use-lesson-sentence-transport';
import {
  getPendingShadowingAttempt,
  removePendingShadowingAttempt,
  savePendingShadowingAttempt,
} from './pending-attempt-store';
import {
  cancelShadowingAttempt,
  getShadowingAttempt,
  getShadowingConstraints,
  submitShadowingAttempt,
} from './shadowing-api';
import { ShadowingFeedbackCard } from './shadowing-feedback-card';
import { ShadowingHistorySheet } from './shadowing-history-sheet';
import {
  SHADOWING_PASS_SCORE,
  type ShadowingSubmission,
  computeShadowingSessionSummary,
  createShadowingSubmission,
  isTerminalShadowingStatus,
  mergeShadowingQuota,
  nextShadowingPollDelayMs,
} from './shadowing-logic';
import { ShadowingRecorderDock } from './shadowing-recorder-dock';
import type {
  ShadowingAccepted,
  ShadowingAttemptView,
  ShadowingQuotaSnapshot,
} from './shadowing-types';
import { useShadowingAttemptPlayer } from './use-shadowing-attempt-player';

const utcResetFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
  month: 'short',
  day: 'numeric',
});

function formatUtcReset(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return utcResetFormatter.format(parsed);
}

export const ShadowingPractice = memo(function ShadowingPractice({
  lessonId,
  activityId,
  data,
  queryKey,
  controller,
  curriculumContext,
  onAnnotation,
  onLookupWord,
  onReloadLesson,
  onNavigateBack,
}: {
  lessonId: string;
  activityId: string;
  data: LessonActivity;
  queryKey: readonly unknown[];
  controller: PlaybackController | null;
  curriculumContext?: CurriculumContext;
  onAnnotation: (sentence: LessonSentence, annotation: LessonAnnotation) => void;
  onLookupWord: (sentence: LessonSentence, term: string) => void;
  onReloadLesson: () => void;
  onNavigateBack: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { settings } = useLessonModeSettings('SHADOWING');
  const display = useMemo(() => toStudyDisplayPreferences('SHADOWING', settings), [settings]);

  const [index, setIndex] = useState(() => {
    const firstUnpassed = data.sentences.findIndex(
      (item) => (item.bestScore ?? -1) < SHADOWING_PASS_SCORE,
    );
    return Math.max(0, firstUnpassed);
  });
  const [playbackMode, setPlaybackMode] = useState<LessonTransportMode>('pauseAfterSentence');
  const [sentencePickerOpen, setSentencePickerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [staleRevision, setStaleRevision] = useState(false);
  const [submitErrorMessage, setSubmitErrorMessage] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [quotaOverride, setQuotaOverride] = useState<ShadowingQuotaSnapshot | null>(null);
  const [tappedContext, setTappedContext] = useState<Set<string>>(new Set());

  const sentence = data.sentences[Math.min(index, Math.max(0, data.sentences.length - 1))];
  const sentenceId = sentence?.id ?? '';

  const pendingSubmissionRef = useRef<ShadowingSubmission | null>(null);
  const pollCountRef = useRef(0);
  const handledTerminalIdRef = useRef<string | null>(null);
  const activeSentenceIdRef = useRef(sentenceId);
  activeSentenceIdRef.current = sentenceId;

  const constraintsQuery = useQuery({
    queryKey: queryKeys.lessons.shadowingConstraints(lessonId, activityId, sentenceId, data.revision),
    enabled: Boolean(sentenceId),
    retry: false,
    queryFn: ({ signal }) =>
      getShadowingConstraints(client, lessonId, activityId, sentenceId, data.revision, signal),
  });

  useEffect(() => {
    if (constraintsQuery.data) {
      setQuotaOverride(constraintsQuery.data);
      setStaleRevision(false);
    }
  }, [constraintsQuery.data]);

  useEffect(() => {
    const err = constraintsQuery.error;
    if (err instanceof ApiError && err.kind === 'conflict' && err.code === 'STALE_REVISION') {
      setStaleRevision(true);
    }
  }, [constraintsQuery.error]);

  const effectiveQuota: ShadowingQuotaSnapshot | null = quotaOverride ?? constraintsQuery.data ?? null;

  const recorder = useAudioRecorder({
    maxDurationSeconds: constraintsQuery.data?.maxDurationSeconds,
    maxBytes: constraintsQuery.data?.maxUploadBytes,
  });

  usePracticeActivity(activityId, controller, recorder.isRecording ? recorder.durationMs : undefined);

  // Hydrate pending attempt from AsyncStorage on sentence change so polling resumes automatically.
  useEffect(() => {
    let cancelled = false;
    if (!sentenceId) return;
    setActiveAttemptId(null);
    pollCountRef.current = 0;
    handledTerminalIdRef.current = null;
    setSubmitErrorMessage(null);
    setCancelNotice(null);

    void getPendingShadowingAttempt(lessonId, activityId, sentenceId).then((pending) => {
      if (cancelled || activeSentenceIdRef.current !== sentenceId) return;
      if (pending && pending.revision === data.revision) {
        setActiveAttemptId(pending.attemptId);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activityId, data.revision, lessonId, sentenceId]);

  const attemptQuery = useQuery({
    queryKey: queryKeys.lessons.shadowingAttempt(activeAttemptId ?? 'none'),
    enabled: Boolean(activeAttemptId),
    retry: false,
    queryFn: ({ signal }) => getShadowingAttempt(client, activeAttemptId!, signal),
    refetchInterval: (query) => {
      const err = query.state.error;
      if (err instanceof ApiError && err.kind === 'notFound') {
        return false;
      }
      const status = query.state.data?.status;
      if (isTerminalShadowingStatus(status)) {
        return false;
      }
      const delay = nextShadowingPollDelayMs(pollCountRef.current, status);
      pollCountRef.current += 1;
      return delay;
    },
  });

  const activeView: ShadowingAttemptView | undefined = attemptQuery.data;
  const isPolling = Boolean(activeAttemptId)
    && !attemptQuery.isError
    && !isTerminalShadowingStatus(activeView?.status);

  const scoredResult = activeView?.status === 'SUCCEEDED' && activeView.outcome === 'SCORED'
    ? activeView.result
    : null;

  const clearRecordingRef = useRef(recorder.clearRecording);
  clearRecordingRef.current = recorder.clearRecording;
  const refetchConstraintsRef = useRef(constraintsQuery.refetch);
  refetchConstraintsRef.current = constraintsQuery.refetch;

  // Handle terminal attempt side effects exactly once per attemptId.
  useEffect(() => {
    if (!activeView || !isTerminalShadowingStatus(activeView.status)) return;
    if (handledTerminalIdRef.current === activeView.attemptId) return;
    handledTerminalIdRef.current = activeView.attemptId;

    void removePendingShadowingAttempt(
      activeView.lessonId,
      activeView.activityId,
      activeView.sentenceId,
    );

    if (activeView.status === 'SUCCEEDED' && activeView.outcome === 'SCORED') {
      pendingSubmissionRef.current = null;
      clearRecordingRef.current();
      const score = activeView.overallScore ?? Math.round(activeView.result?.scores.overall ?? 0);
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Safe no-op in test or unsupported devices.
      }

      queryClient.setQueryData<LessonActivity>(queryKey, (current) => {
        if (!current) return current;
        const nextSentences = current.sentences.map((item) => {
          if (item.id !== activeView.sentenceId) return item;
          const nextBest = Math.max(item.bestScore ?? 0, score);
          return {
            ...item,
            attempted: true,
            latestScore: score,
            bestScore: nextBest,
          };
        });
        const completedItems = nextSentences.filter(
          (item) => (item.bestScore ?? -1) >= SHADOWING_PASS_SCORE,
        ).length;
        const bestOverall = nextSentences.reduce<number | null>(
          (best, item) =>
            item.bestScore == null ? best : Math.max(best ?? 0, item.bestScore),
          current.activity.bestScore,
        );
        const allPassed = nextSentences.length > 0 && completedItems >= nextSentences.length;
        return {
          ...current,
          activity: {
            ...current.activity,
            completedItems,
            totalItems: nextSentences.length,
            bestScore: bestOverall,
            status: allPassed
              ? 'COMPLETED'
              : current.activity.status === 'COMPLETED'
                ? 'COMPLETED'
                : 'IN_PROGRESS',
          },
          sentences: nextSentences,
        };
      });

      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.lessons.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() }),
      ]);
      void refetchConstraintsRef.current();
      return;
    }

    // NO_SPEECH, CANCELLED, or FAILED releases reserved quota on server -> refresh quota.
    void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() });
    void refetchConstraintsRef.current();
  }, [activeView, queryClient, queryKey]);

  const transportRef = useRef<ReturnType<typeof useLessonSentenceTransport> | null>(null);
  const stopRecordingRef = useRef(recorder.stopRecording);
  stopRecordingRef.current = recorder.stopRecording;
  const stopPreviewRef = useRef(recorder.stopPreview);
  stopPreviewRef.current = recorder.stopPreview;

  const attemptPlayer = useShadowingAttemptPlayer({
    attemptId: activeView?.attemptId,
    audioAvailable: Boolean(activeView?.audioAvailable),
    expiresAt: activeView?.expiresAt,
    words: scoredResult?.words ?? [],
    onBeforePlay: () => {
      transportRef.current?.pause();
      stopPreviewRef.current();
      if (recorder.isRecording) {
        void stopRecordingRef.current();
      }
    },
  });
  const pauseAttemptPlayerRef = useRef(attemptPlayer.pause);
  pauseAttemptPlayerRef.current = attemptPlayer.pause;

  const resetSentenceUi = useCallback((nextIndex: number) => {
    pendingSubmissionRef.current = null;
    pollCountRef.current = 0;
    handledTerminalIdRef.current = null;
    pauseAttemptPlayerRef.current();
    stopPreviewRef.current();
    if (recorder.isRecording) {
      void stopRecordingRef.current();
    }
    clearRecordingRef.current();
    setActiveAttemptId(null);
    setSubmitErrorMessage(null);
    setCancelNotice(null);
    setTappedContext(new Set());
    setIndex(nextIndex);
  }, [recorder.isRecording]);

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

  const stopOtherAudioForReference = useCallback(() => {
    pauseAttemptPlayerRef.current();
    stopPreviewRef.current();
    if (recorder.isRecording) {
      void stopRecordingRef.current();
    }
  }, [recorder.isRecording]);

  const submitMutation = useMutation({
    mutationFn: ({
      targetSentenceId,
      revision,
      createFormData,
      idempotencyKey,
    }: {
      targetSentenceId: string;
      revision: number;
      createFormData: () => FormData;
      idempotencyKey: string;
    }) =>
      submitShadowingAttempt(
        client,
        lessonId,
        activityId,
        targetSentenceId,
        revision,
        createFormData,
        idempotencyKey,
      ),
    onSuccess: async (accepted: ShadowingAccepted, variables) => {
      setSubmitErrorMessage(null);
      setCancelNotice(null);
      pollCountRef.current = 0;
      handledTerminalIdRef.current = null;
      setQuotaOverride((prev) => mergeShadowingQuota(prev ?? constraintsQuery.data ?? null, accepted));
      await savePendingShadowingAttempt({
        attemptId: accepted.attemptId,
        jobId: accepted.jobId,
        lessonId,
        activityId,
        sentenceId: variables.targetSentenceId,
        revision: variables.revision,
        expiresAt: accepted.expiresAt,
        createdAt: new Date().toISOString(),
      });
      if (activeSentenceIdRef.current === variables.targetSentenceId) {
        setActiveAttemptId(accepted.attemptId);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() });
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError) {
        if (err.kind === 'forbidden') {
          setUpgradeError(err);
          setUpgradeOpen(true);
          return;
        }
        if (err.kind === 'conflict' && err.code === 'STALE_REVISION') {
          setStaleRevision(true);
          setSubmitErrorMessage(null);
          return;
        }
        if (err.kind === 'conflict' && err.code === 'IDEMPOTENCY_CONFLICT') {
          pendingSubmissionRef.current = null;
          setSubmitErrorMessage(t('lessons.shadowing.errors.submitFailed'));
          return;
        }
        if (err.kind === 'payloadTooLarge') {
          setSubmitErrorMessage(t('lessons.shadowing.errors.fileTooLarge'));
          return;
        }
        if (err.kind === 'validation') {
          setSubmitErrorMessage(err.detail || t('lessons.shadowing.errors.invalidRecording'));
          return;
        }
        if (err.kind === 'rateLimited') {
          setSubmitErrorMessage(t('lessons.shadowing.errors.rateLimited'));
          return;
        }
      }
      setSubmitErrorMessage(t('lessons.shadowing.errors.submitFailed'));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (attemptId: string) => cancelShadowingAttempt(client, attemptId),
    onSuccess: () => {
      setCancelNotice(null);
      void attemptQuery.refetch();
    },
    onError: (err: unknown) => {
      if (err instanceof ApiError && err.kind === 'conflict') {
        setCancelNotice(t('lessons.shadowing.errors.cancelAlreadyFinished'));
      } else {
        setCancelNotice(t('lessons.shadowing.errors.cancelFailed'));
      }
      void attemptQuery.refetch();
    },
  });

  const resetSubmitMutationRef = useRef(submitMutation.reset);
  resetSubmitMutationRef.current = submitMutation.reset;
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  const attemptIsPlayingRef = useRef(attemptPlayer.isPlaying);
  attemptIsPlayingRef.current = attemptPlayer.isPlaying;
  const pendingDrainStopRef = useRef(false);
  const drainingAudioRef = useRef(false);

  const guardedRecorder = useMemo<AudioRecorderController>(() => ({
    ...recorder,
    startRecording: async () => {
      const activeCtrl = controllerRef.current;
      const wasPlaying = Boolean(
        activeCtrl?.isPlaying || attemptIsPlayingRef.current || recorder.isPreviewPlaying,
      );
      const drainMs = activeCtrl?.sourceKind === 'youtube' ? 220 : 120;
      pendingDrainStopRef.current = false;
      drainingAudioRef.current = wasPlaying;

      transportRef.current?.pause();
      pauseAttemptPlayerRef.current();
      stopPreviewRef.current();
      setSubmitErrorMessage(null);
      setCancelNotice(null);
      setActiveAttemptId(null);
      handledTerminalIdRef.current = null;
      pendingSubmissionRef.current = null;
      resetSubmitMutationRef.current();

      if (wasPlaying) {
        await new Promise<void>((resolve) => setTimeout(resolve, drainMs));
      }
      drainingAudioRef.current = false;
      if (pendingDrainStopRef.current) {
        pendingDrainStopRef.current = false;
        return false;
      }
      return recorder.startRecording();
    },
    stopRecording: async () => {
      if (drainingAudioRef.current) {
        pendingDrainStopRef.current = true;
        return null;
      }
      return recorder.stopRecording();
    },
    togglePreview: async () => {
      transportRef.current?.pause();
      pauseAttemptPlayerRef.current();
      return recorder.togglePreview();
    },
    clearRecording: () => {
      pendingDrainStopRef.current = true;
      pendingSubmissionRef.current = null;
      resetSubmitMutationRef.current();
      setSubmitErrorMessage(null);
      recorder.clearRecording();
    },
  }), [recorder]);

  const handleLookupSentenceWord = useCallback((term: string) => {
    if (!sentence) return;
    transportRef.current?.pause();
    onLookupWord(sentence, term);
  }, [onLookupWord, sentence]);

  const handleLookupFeedbackWord = useCallback((term: string) => {
    if (!sentence) return;
    transportRef.current?.pause();
    pauseAttemptPlayerRef.current();
    onLookupWord(sentence, term);
  }, [onLookupWord, sentence]);

  const handleToggleReferenceForFeedback = useCallback(() => {
    stopOtherAudioForReference();
    transportRef.current?.togglePlay();
  }, [stopOtherAudioForReference]);

  const handleRevealContext = useCallback((key: string) => {
    setTappedContext((current) => new Set(current).add(key));
  }, []);

  const handleContextAnnotation = useCallback((annotation: LessonAnnotation) => {
    if (!sentence) return;
    onAnnotation(sentence, annotation);
  }, [onAnnotation, sentence]);

  const changeSentence = useCallback((nextIndex: number, autoPlay = false) => {
    if (nextIndex < 0 || nextIndex >= data.sentences.length) return;
    const target = data.sentences[nextIndex];
    if (!target) return;
    resetSentenceUi(nextIndex);
    if (autoPlay) {
      transportRef.current?.playSentence(target);
    } else {
      transportRef.current?.pause();
    }
  }, [data.sentences, resetSentenceUi]);

  const handleNextSentenceFromFeedback = useCallback(() => {
    changeSentence(index + 1, true);
  }, [changeSentence, index]);

  if (!sentence) {
    return <Text>{t('lessons.shadowing.noSentences')}</Text>;
  }

  const summary = computeShadowingSessionSummary(data.sentences);
  const progressValue = summary.totalCount > 0
    ? (summary.completedCount / summary.totalCount) * 100
    : 0;

  const isQuotaBlocked = Boolean(
    (constraintsQuery.error instanceof ApiError && constraintsQuery.error.kind === 'forbidden')
    || (effectiveQuota && !effectiveQuota.quotaAllowed),
  );
  const quotaResetLabel = formatUtcReset(effectiveQuota?.quotaResetAt);

  const handleSubmitRecording = () => {
    if (!recorder.recordingUri || submitMutation.isPending) return;
    if (isQuotaBlocked) {
      if (constraintsQuery.error instanceof ApiError && constraintsQuery.error.kind === 'forbidden') {
        setUpgradeError(constraintsQuery.error);
      } else if (effectiveQuota) {
        setUpgradeError(
          new ApiError({
            kind: 'forbidden',
            status: 403,
            code: effectiveQuota.lockReason ?? 'QUOTA_EXCEEDED',
            featureKey: 'speech.shadowing',
            limit: effectiveQuota.quotaLimit ?? undefined,
            remaining: effectiveQuota.quotaRemaining ?? undefined,
            resetAt: effectiveQuota.quotaResetAt ?? undefined,
          }),
        );
      }
      setUpgradeOpen(true);
      return;
    }

    const factory = recorder.createFormDataFactory('audio');
    if (!factory) return;

    const submission = createShadowingSubmission(
      pendingSubmissionRef.current,
      {
        sentenceId: sentence.id,
        revision: data.revision,
        recordingUri: recorder.recordingUri,
      },
      generateIdempotencyKey,
    );
    pendingSubmissionRef.current = submission;
    setSubmitErrorMessage(null);
    submitMutation.mutate({
      targetSentenceId: sentence.id,
      revision: data.revision,
      createFormData: factory,
      idempotencyKey: submission.idempotencyKey,
    });
  };

  const isLoadingMedia = Boolean(controller?.isLoading);
  const isAdPlaying = Boolean(controller?.isAdPlaying);
  const mediaError = controller?.error ?? null;
  const isPlayingRefAudio = Boolean(controller?.isPlaying);
  const mediaDisabled = !controller || isLoadingMedia || isAdPlaying || Boolean(mediaError);
  const hasNextSentence = index < data.sentences.length - 1;

  return (
    <View className="gap-3">
      {/* 1. Compact Studio Top Status Strip */}
      <View className="flex-row items-center gap-2 px-0.5">
        <View className="flex-1">
          <ProgressBar
            value={progressValue}
            tone={summary.allCompleted ? 'success' : 'primary'}
            accessibilityLabel={t('lessons.progress')}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('lessons.shadowing.sentenceListLabel')}
          onPress={() => setSentencePickerOpen(true)}
          className="min-h-8 flex-row items-center gap-1 rounded-full border border-border/70 bg-surface px-2.5 py-1 active:opacity-80"
        >
          <Icon icon={ListVideo} size={13} tone="muted" accessible={false} />
          <Text variant="micro" numeric className="font-bold text-foreground">
            {`${index + 1}/${data.sentences.length}`}
          </Text>
          <Icon icon={ChevronDown} size={13} tone="muted" accessible={false} />
        </Pressable>

        {effectiveQuota?.quotaLimit != null && effectiveQuota.quotaRemaining != null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('lessons.shadowing.quotaRemaining', {
              remaining: effectiveQuota.quotaRemaining,
              limit: effectiveQuota.quotaLimit,
            })}
            onPress={() => {
              setUpgradeError(null);
              setUpgradeOpen(true);
            }}
            className="min-h-8 items-center justify-center rounded-full border px-2.5 py-1 active:opacity-80"
            style={{
              borderColor: effectiveQuota.quotaAllowed ? colors.border : colors.warning,
              backgroundColor: effectiveQuota.quotaAllowed ? colors.surface : colors.warningSubtle,
            }}
          >
            <Text
              variant="micro"
              numeric
              numberOfLines={1}
              className="font-semibold"
              style={{ color: effectiveQuota.quotaAllowed ? colors.foreground : colors.warningSubtleForeground }}
            >
              {t('lessons.shadowing.quotaRemaining', {
                remaining: effectiveQuota.quotaRemaining,
                limit: effectiveQuota.quotaLimit,
              })}
            </Text>
          </Pressable>
        ) : null}

        <IconButton
          accessibilityLabel={t('lessons.shadowing.history.button')}
          variant="outline"
          size="xs"
          icon={<Icon icon={History} size={15} tone="foreground" />}
          onPress={() => {
            transport.pause();
            attemptPlayer.pause();
            recorder.stopPreview();
            setHistoryOpen(true);
          }}
        />
      </View>

      {/* 2. Hero Target Sentence Stage with Integrated Reference Audio Bar */}
      <Card className="gap-2 border-border/70 bg-surface px-3.5 py-2.5" padding="sm">
        {sentence.audioStartMs != null || sentence.bestScore != null ? (
          <View className="flex-row items-center justify-between gap-2">
            {sentence.audioStartMs != null ? (
              <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                {formatTimeMs(sentence.audioStartMs)}
              </Text>
            ) : <View />}
            {sentence.bestScore != null ? (
              <Badge
                tone={sentence.bestScore >= SHADOWING_PASS_SCORE ? 'success' : 'primary'}
                label={t('lessons.shadowing.bestScore', { score: sentence.bestScore })}
              />
            ) : null}
          </View>
        ) : null}

        <View className="gap-1">
          <KaraokeSentenceText
            sentence={sentence}
            controller={controller}
            enabled={settings.karaokeHighlighting}
            thoughtGroups={settings.thoughtGroups}
            highlightVocabulary={settings.showVocabularyNotes}
            highlightGrammar={settings.showGrammarNotes}
            textClassName="text-[17px] font-medium leading-[24px] text-foreground"
            onLookupWord={handleLookupSentenceWord}
          />

          {settings.showIpa && sentence.ipa ? (
            <Text variant="micro" className="text-[12px] leading-[17px] text-muted-foreground">
              {sentence.ipa}
            </Text>
          ) : null}

          {settings.showTranslation && sentence.translation ? (
            <Text variant="caption" className="text-[13px] leading-[18px] text-foreground/80">
              {sentence.translation}
            </Text>
          ) : null}
        </View>

        {isAdPlaying && !mediaError ? (
          <View className="flex-row items-center gap-2 rounded-xl border border-primary/25 bg-primary-subtle px-2.5 py-1.5">
            <Icon icon={Info} size={14} tone="primary" accessible={false} />
            <Text variant="micro" numberOfLines={2} className="flex-1 text-primary-subtle-foreground">
              {t('media.youtubeAdPlaying')}
            </Text>
          </View>
        ) : null}

        {mediaError ? (
          <View className="flex-row items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive-subtle px-2.5 py-1.5">
            <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
              <Icon icon={AlertCircle} size={15} tone="destructive" accessible={false} />
              <Text variant="micro" numberOfLines={2} className="flex-1 text-destructive-subtle-foreground">
                {t(mediaError.code === 'youtube' ? 'media.youtubeError' : 'media.audioError')}
              </Text>
            </View>
            {controller?.retry ? (
              <Button size="xs" variant="outline" onPress={controller.retry}>
                {t('common:actions.retry')}
              </Button>
            ) : null}
          </View>
        ) : null}

        {/* Tailored Shadowing Reference Transport Strip */}
        <View className="flex-row items-center justify-between gap-1 border-t border-border/45 pt-2">
          <View className="flex-row items-center gap-0.5">
            <IconButton
              accessibilityLabel={t('lessons.watch.prevSentence')}
              variant="ghost"
              size="xs"
              hitSlop={6}
              disabled={index <= 0 || mediaDisabled}
              icon={<Icon icon={SkipBack} size={15} />}
              onPress={() => {
                stopOtherAudioForReference();
                transport.jumpDelta(-1, true);
              }}
            />
            <IconButton
              accessibilityLabel={transport.isRepeating ? t('lessons.dictation.stopRepeat') : t('lessons.dictation.repeatSentence')}
              variant={transport.isRepeating ? 'default' : 'ghost'}
              size="xs"
              hitSlop={6}
              disabled={!transport.currentRange || mediaDisabled}
              icon={<Icon icon={Repeat} size={14} tone={transport.isRepeating ? 'primaryForeground' : 'foreground'} />}
              onPress={() => {
                stopOtherAudioForReference();
                transport.toggleLoop();
              }}
            />
            <IconButton
              accessibilityLabel={t('lessons.watch.replaySentence')}
              variant="ghost"
              size="xs"
              hitSlop={6}
              disabled={!transport.currentRange || mediaDisabled}
              icon={<Icon icon={RotateCcw} size={15} />}
              onPress={() => {
                stopOtherAudioForReference();
                transport.replayCurrent();
              }}
            />
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlayingRefAudio ? t('media.pause') : t('lessons.shadowing.playReference')}
            accessibilityState={{ disabled: mediaDisabled }}
            disabled={mediaDisabled}
            onPress={() => {
              stopOtherAudioForReference();
              transport.togglePlay();
            }}
            className="h-9 w-9 items-center justify-center rounded-full bg-primary active:opacity-85 disabled:opacity-45"
          >
            {isLoadingMedia ? (
              <ActivityIndicator size="small" color={colors.primaryForeground} />
            ) : (
              <Icon
                icon={isPlayingRefAudio ? Pause : Play}
                size={17}
                tone="primaryForeground"
                accessible={false}
              />
            )}
          </Pressable>

          <View className="flex-row items-center gap-0.5">
            <IconButton
              accessibilityLabel={t('lessons.watch.nextSentence')}
              variant="ghost"
              size="xs"
              hitSlop={6}
              disabled={!hasNextSentence || mediaDisabled}
              icon={<Icon icon={SkipForward} size={15} />}
              onPress={() => {
                stopOtherAudioForReference();
                transport.jumpDelta(1, true);
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('media.speedRate', { rate: transport.currentRate })}
              disabled={mediaDisabled}
              onPress={transport.cycleRate}
              hitSlop={6}
              className="min-h-8 min-w-[34px] items-center justify-center rounded-full px-1 active:opacity-75 disabled:opacity-40"
            >
              <Text variant="micro" numeric className="font-bold text-primary">
                {transport.rateLabel}
              </Text>
            </Pressable>
          </View>
        </View>
      </Card>

      {/* Stale Revision / Constraints Error / Quota Exhausted Banners */}
      {staleRevision ? (
        <AlertBanner
          tone="warning"
          message={t('lessons.shadowing.errors.staleRevision')}
          actionLabel={t('lessons.shadowing.errors.reloadLesson')}
          onAction={onReloadLesson}
        />
      ) : constraintsQuery.isError && !(constraintsQuery.error instanceof ApiError && constraintsQuery.error.kind === 'forbidden') ? (
        <AlertBanner
          tone="error"
          message={t('lessons.shadowing.errors.constraintsFailed')}
          actionLabel={t('common:actions.retry')}
          onAction={() => void constraintsQuery.refetch()}
        />
      ) : null}

      {isQuotaBlocked && !staleRevision ? (
        <AlertBanner
          tone="warning"
          title={t('lessons.shadowing.quotaExhausted')}
          message={
            quotaResetLabel
              ? t('lessons.shadowing.quotaResetAt', { resetAt: quotaResetLabel })
              : t('lessons.shadowing.quotaExhausted')
          }
          actionLabel={t('entitlement.upgradeCta')}
          onAction={() => {
            if (constraintsQuery.error instanceof ApiError && constraintsQuery.error.kind === 'forbidden') {
              setUpgradeError(constraintsQuery.error);
            } else if (effectiveQuota) {
              setUpgradeError(
                new ApiError({
                  kind: 'forbidden',
                  status: 403,
                  code: effectiveQuota.lockReason ?? 'QUOTA_EXCEEDED',
                  featureKey: 'speech.shadowing',
                  limit: effectiveQuota.quotaLimit ?? undefined,
                  remaining: effectiveQuota.quotaRemaining ?? undefined,
                  resetAt: effectiveQuota.quotaResetAt ?? undefined,
                }),
              );
            }
            setUpgradeOpen(true);
          }}
        />
      ) : null}

      {/* 3. Bespoke Studio Recorder Dock OR Active Polling Card */}
      {isPolling ? (
        <Card className="gap-3 border-primary/30 bg-primary-subtle/40" padding="md">
          <View className="flex-row items-center gap-2.5">
            <Icon icon={AudioLines} size={18} tone="primary" />
            <Text variant="subtitle" className="flex-1 font-semibold text-foreground">
              {t(
                activeView?.status === 'RUNNING'
                  ? 'lessons.shadowing.status.RUNNING'
                  : activeView?.status === 'RETRY_WAIT'
                    ? 'lessons.shadowing.status.RETRY_WAIT'
                    : activeView?.status === 'CANCEL_REQUESTED'
                      ? 'lessons.shadowing.status.CANCEL_REQUESTED'
                      : 'lessons.shadowing.status.QUEUED',
              )}
            </Text>
          </View>
          <Skeleton className="h-10 w-full rounded-xl" />
          {cancelNotice ? (
            <Text variant="caption" className="text-muted-foreground">
              {cancelNotice}
            </Text>
          ) : null}
          {activeView?.status !== 'CANCEL_REQUESTED' ? (
            <Button
              size="sm"
              variant="outline"
              loading={cancelMutation.isPending}
              disabled={cancelMutation.isPending}
              onPress={() => activeAttemptId && cancelMutation.mutate(activeAttemptId)}
            >
              {t(cancelMutation.isPending ? 'lessons.shadowing.cancelling' : 'lessons.shadowing.cancelAssessment')}
            </Button>
          ) : null}
        </Card>
      ) : (
        <View className="gap-2.5">
          {!activeAttemptId || isTerminalShadowingStatus(activeView?.status) ? (
            <ShadowingRecorderDock
              recorder={guardedRecorder}
              recordingMode={settings.recordingMode}
              isSubmitting={submitMutation.isPending}
              submitHasError={submitMutation.isError}
              submitDisabled={submitMutation.isPending || staleRevision}
              onSubmit={handleSubmitRecording}
              onReRecord={() => {
                guardedRecorder.clearRecording();
                void guardedRecorder.startRecording();
              }}
            />
          ) : null}

          {submitErrorMessage && !staleRevision ? (
            <AlertBanner
              tone="error"
              message={submitErrorMessage}
            />
          ) : null}
        </View>
      )}

      {/* Attempt Polling Error */}
      {activeAttemptId && attemptQuery.isError ? (
        <AlertBanner
          tone="error"
          message={
            attemptQuery.error instanceof ApiError && attemptQuery.error.kind === 'notFound'
              ? t('lessons.shadowing.errors.audioExpired')
              : t('lessons.shadowing.errors.loadAttemptFailed')
          }
          actionLabel={
            attemptQuery.error instanceof ApiError && attemptQuery.error.kind === 'notFound'
              ? undefined
              : t('common:actions.retry')
          }
          onAction={
            attemptQuery.error instanceof ApiError && attemptQuery.error.kind === 'notFound'
              ? undefined
              : () => void attemptQuery.refetch()
          }
        />
      ) : null}

      {/* 4. Terminal Result Panels */}
      {scoredResult && activeView ? (
        <ShadowingFeedbackCard
          referenceText={activeView.referenceText || sentence.text}
          result={scoredResult}
          audioAvailable={activeView.audioAvailable}
          attemptPlayer={attemptPlayer}
          isReferencePlaying={Boolean(controller?.isPlaying)}
          onToggleReference={handleToggleReferenceForFeedback}
          onLookupWord={handleLookupFeedbackWord}
          onNextSentence={hasNextSentence ? handleNextSentenceFromFeedback : undefined}
        />
      ) : null}

      {activeView?.status === 'SUCCEEDED' && activeView.outcome === 'NO_SPEECH' ? (
        <Card className="gap-2 border-warning/40 bg-warning-subtle/60" padding="md">
          <View className="flex-row items-center gap-2">
            <Icon icon={AlertTriangle} size={18} tone="warning" />
            <Text variant="subtitle" className="flex-1 font-semibold text-warning-subtle-foreground">
              {t('lessons.shadowing.noSpeechTitle')}
            </Text>
          </View>
          <Text variant="caption" className="text-warning-subtle-foreground">
            {t('lessons.shadowing.noSpeechMessage')}
          </Text>
          <Text variant="micro" className="text-muted-foreground">
            {t('lessons.shadowing.quotaReleasedNote')}
          </Text>
          <Button
            size="sm"
            variant="outline"
            leftIcon={<Icon icon={Mic} size={15} tone="primary" />}
            onPress={() => void guardedRecorder.startRecording()}
          >
            {t('lessons.shadowing.reRecord')}
          </Button>
        </Card>
      ) : null}

      {activeView?.status === 'CANCELLED' ? (
        <AlertBanner
          tone="info"
          message={t('lessons.shadowing.status.CANCELLED')}
        />
      ) : null}

      {activeView?.status === 'FAILED' ? (
        <AlertBanner
          tone="error"
          message={t(`lessons.shadowing.failure.${activeView.errorCode ?? 'DEFAULT'}` as 'lessons.shadowing.failure.DEFAULT', {
            defaultValue: t('lessons.shadowing.failure.DEFAULT'),
          })}
          actionLabel={t('lessons.shadowing.reRecord')}
          onAction={() => void guardedRecorder.startRecording()}
        />
      ) : null}

      {/* Contextual Layers */}
      <ContextSection
        sentence={sentence}
        display={display}
        tapped={tappedContext}
        onReveal={handleRevealContext}
        onAnnotation={handleContextAnnotation}
      />

      {/* Session Summary Card */}
      {(summary.allCompleted || data.activity.status === 'COMPLETED') && summary.totalCount > 0 ? (
        <Card className="gap-3 border-success/40 bg-success-subtle/60" padding="md">
          <View className="flex-row items-center gap-2.5">
            <Icon icon={Award} size={22} tone="success" />
            <View className="min-w-0 flex-1">
              <Text variant="h3" className="text-foreground">
                {t('lessons.shadowing.summary.title')}
              </Text>
              <Text variant="caption" className="text-muted-foreground">
                {t('lessons.shadowing.summary.subtitle', { threshold: SHADOWING_PASS_SCORE })}
              </Text>
            </View>
          </View>

          <View className="flex-row flex-wrap gap-2">
            <Badge
              tone="success"
              label={t('lessons.shadowing.summary.completedCount', {
                completed: summary.completedCount,
                total: summary.totalCount,
              })}
            />
            {summary.averageBestScore != null ? (
              <Badge
                tone="primary"
                label={t('lessons.shadowing.summary.averageScore', {
                  score: summary.averageBestScore,
                })}
              />
            ) : null}
          </View>

          <View className="flex-row flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              className="flex-1"
              onPress={() => changeSentence(summary.weakestSentenceIndex, true)}
            >
              {t('lessons.shadowing.summary.practiceWeakest')}
            </Button>
            {!curriculumContext ? (
              <Button size="sm" className="flex-1" onPress={onNavigateBack}>
                {t('lessons.shadowing.summary.backToOverview')}
              </Button>
            ) : null}
          </View>
          {curriculumContext ? (
            <CurriculumNextStepBar context={curriculumContext} />
          ) : null}
        </Card>
      ) : null}

      {/* Sentence Picker Sheet */}
      <Sheet
        open={sentencePickerOpen}
        onClose={() => setSentencePickerOpen(false)}
        scrollable={false}
        title={t('lessons.shadowing.sentenceListLabel')}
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
            const passed = (item.bestScore ?? -1) >= SHADOWING_PASS_SCORE;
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
                  <View className="flex-row items-center gap-1.5">
                    {item.bestScore != null ? (
                      <Badge
                        tone={passed ? 'success' : 'outline'}
                        label={`${item.bestScore}%`}
                      />
                    ) : null}
                    {passed ? <Icon icon={Check} size={14} tone="success" accessible={false} /> : null}
                  </View>
                </View>
                <Text variant="caption" numberOfLines={2} className="text-foreground">
                  {item.text}
                </Text>
              </Pressable>
            );
          }}
        />
      </Sheet>

      {/* History Sheet */}
      <ShadowingHistorySheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        lessonId={lessonId}
        activityId={activityId}
        currentSentenceId={sentence.id}
        sentences={data.sentences}
        isReferencePlaying={Boolean(controller?.isPlaying)}
        onPlaySentenceReference={(target) => {
          stopOtherAudioForReference();
          transport.playSentence(target);
        }}
        onPauseReference={transport.pause}
        onJumpToSentence={(targetIndex) => changeSentence(targetIndex, true)}
        onLookupWord={onLookupWord}
      />

      {/* Quota / Entitlement Upgrade Sheet */}
      <UpgradePromptSheet
        open={upgradeOpen}
        onClose={() => setUpgradeOpen(false)}
        error={upgradeError}
        featureLabel={t('lessons.activities.SHADOWING')}
      />
    </View>
  );
});
