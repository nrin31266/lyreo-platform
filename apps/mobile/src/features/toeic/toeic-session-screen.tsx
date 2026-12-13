import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, ChevronUp, Clock, Headphones, LayoutGrid, Link2, Play, Unlink2 } from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useAssessmentSession } from '@/features/assessment/assessment-queries';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import { useAssessmentSessionController } from '@/features/assessment/use-assessment-session';
import { CurriculumNextStepBar, CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import { APP_ROUTES, buildCurriculumPathRoute, type CurriculumContext } from '@/navigation/routes';
import { buildToeicSessionRoute, parseToeicSessionLaunch, type ToeicSessionLaunch } from '@/navigation/toeic-route';
import { ToeicAudioBar } from './components/toeic-audio-bar';
import { ToeicDirectionScreen } from './components/toeic-direction-screen';
import { ToeicFocusedReview, type ReviewFocus } from './components/toeic-focused-review';
import { ToeicListeningStep } from './components/toeic-listening-step';
import { ToeicScrollableQuestions } from './components/toeic-question';
import { ToeicQuestionNavigatorSheet } from './components/toeic-question-navigator-sheet';
import { DEFAULT_PASSAGE_FONT_STEP, ToeicReadingGroupStep } from './components/toeic-reading-group-step';
import { ToeicReviewOverview } from './components/toeic-review-overview';
import { ToeicTimerPill } from './components/toeic-timer-pill';
import { startToeicSession } from './toeic-api';
import type { HighlightSpan } from './toeic-highlight';
import { toeicErrorKey, toeicPartKey } from './toeic-presentation';
import { useToeicReviewProgress } from './toeic-review-progress-store';
import { buildToeicReviewModel, buildToeicSteps, expandWrongPlacementsToCompleteGroups, resolveNextStepMediaAssets, resolveToeicCurriculumStatus } from './toeic-session-model';
import { computeWallClockSnapshot, createToeicClock, type ToeicWallClockRecord } from './toeic-wall-clock';
import { useToeicAudioQueue } from './use-toeic-audio-queue';

function sessionFallback(context?: CurriculumContext) {
  return context ? buildCurriculumPathRoute(context.pathId) : APP_ROUTES.tabs.practice;
}

export function ToeicSessionScreen({ launch }: { launch: ToeicSessionLaunch }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const cache = useQueryClient();
  const [intent] = useState(launch);
  const key = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [created, setCreated] = useState<AssessmentSessionView | null>(null);
  const [error, setError] = useState<unknown>();
  const [showUpgrade, setShowUpgrade] = useState(false);
  const resume = useAssessmentSession(intent.kind === 'RESUME' ? intent.sessionId : undefined);
  const initial = intent.kind === 'RESUME' ? resume.data : created;

  useEffect(() => {
    if (intent.kind === 'RESUME') return;
    let active = true;
    key.current ??= generateIdempotencyKey();
    setError(undefined);
    void startToeicSession(client, intent, key.current).then((session) => {
      if (!active) return;
      cache.setQueryData(queryKeys.assessment.session(session.id), session);
      void cache.invalidateQueries({ queryKey: queryKeys.assessment.sessions('toeic') });
      void cache.invalidateQueries({ queryKey: queryKeys.toeic.all() });
      setCreated(session);
    }).catch((failure: unknown) => {
      if (!active) return;
      setError(failure);
      setShowUpgrade(failure instanceof ApiError && failure.status === 403);
    });
    return () => { active = false; };
  }, [attempt, cache, client, intent]);

  const navigateBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(sessionFallback(intent.curriculumContext));
  }, [intent.curriculumContext, router]);

  if (initial?.domain === 'toeic') return <ToeicWorkspace key={initial.id} initial={initial} launch={intent} />;
  const failure = intent.kind === 'RESUME' ? resume.error : error;
  return <Screen scroll={false} contentWidth="reading">
    <StudySessionHeader backLabel={t('settings.back')} onBack={navigateBack} />
    {initial ? <ErrorState message={t('toeic.invalidRoute')} /> : failure
      ? <ErrorState message={t(toeicErrorKey(failure), { seconds: failure instanceof ApiError ? failure.retryAfterSeconds ?? 30 : 30 })}
        onRetry={() => intent.kind === 'RESUME' ? void resume.refetch() : setAttempt((value) => value + 1)} />
      : <LoadingState />}
    <UpgradePromptSheet open={showUpgrade} onClose={() => setShowUpgrade(false)} error={error instanceof ApiError ? error : null} />
  </Screen>;
}

function ToeicWorkspace({ initial, launch }: { initial: AssessmentSessionView; launch: ToeicSessionLaunch }) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const cache = useQueryClient();
  const {
    session, answers, checkedFeedbackById, checkingQuestionId, checkAnswer, flaggedIds, draftMeta, draftReady, updateDraftMeta, isSubmitting, submitError, submit,
    saveError, saveState, selectAnswer, toggleFlag, retrySave, flushBeforeExit,
  } = useAssessmentSessionController(initial);
  const steps = useMemo(() => buildToeicSteps(session?.questions ?? [], session?.groups ?? []), [session?.groups, session?.questions]);
  const questions = useMemo(() => steps.flatMap((step) => step.questions), [steps]);
  const [currentId, setCurrentId] = useState<string>();
  const [showQuestions, setShowQuestions] = useState(false);
  const [fontStep, setFontStep] = useState(DEFAULT_PASSAGE_FONT_STEP);
  const [highlightsByDoc, setHighlightsByDoc] = useState<Record<string, HighlightSpan[]>>({});
  const handleHighlightsChange = useCallback((docKey: string, nextSpans: HighlightSpan[]) => {
    setHighlightsByDoc((prev) => ({ ...prev, [docKey]: nextSpans }));
  }, []);
  const [directionsOpen, setDirectionsOpen] = useState(false);
  const [eliminatedByQuestion, setEliminatedByQuestion] = useState<Record<string, string[]>>({});
  const [navigator, setNavigator] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [timeUp, setTimeUp] = useState(false);
  const [expired, setExpired] = useState(false);
  const [clock, setClock] = useState<ToeicWallClockRecord>();
  const expiresAt = Date.parse(initial.expiresAt);
  const effectiveQuestionId = currentId
    ?? (draftReady ? draftMeta.currentQuestionId : undefined);
  const foundStepIndex = effectiveQuestionId
    ? steps.findIndex((step) => step.questions.some((question) => question.id === effectiveQuestionId))
    : -1;
  const stepIndex = foundStepIndex >= 0
    ? foundStepIndex
    : draftReady
      ? Math.max(0, Math.min(steps.length - 1, draftMeta.currentStepIndex ?? 0))
      : 0;
  const step = steps[stepIndex];
  const effectiveIndex = effectiveQuestionId
    ? questions.findIndex((question) => question.id === effectiveQuestionId)
    : -1;
  const index = effectiveIndex >= 0 ? effectiveIndex : Math.max(0, questions.findIndex((question) => question.id === step?.questions[0]?.id));
  const prefetch = useMemo(() => resolveNextStepMediaAssets(steps, stepIndex), [stepIndex, steps]);
  const initialized = useRef(false);
  const awaitingIntroExitRef = useRef(false);
  const context = launch.curriculumContext ?? (draftMeta.curriculumContext
    ? parseToeicSessionLaunch({ sessionId: initial.id, curriculumContext: JSON.stringify(draftMeta.curriculumContext) })?.curriculumContext
    : undefined);

  useEffect(() => {
    if (!draftReady || initialized.current || !session || session.status !== 'OPEN') return;
    initialized.current = true;
    const seeded = draftMeta.timerState ?? createToeicClock({
      ...session,
      listeningDurationSeconds: session.listeningDurationSeconds ?? (launch.kind === 'CREATE_FULL_TEST' ? launch.listeningDurationSeconds : undefined),
      readingDurationSeconds: session.readingDurationSeconds ?? (launch.kind === 'CREATE_FULL_TEST' ? launch.readingDurationSeconds : undefined),
    }, launch.kind === 'CREATE_DRILL' ? launch.timedMinutes : undefined);
    setClock(seeded);
    const previous = questions.find((question) => question.id === draftMeta.currentQuestionId)
      ?? steps[draftMeta.currentStepIndex ?? 0]?.questions[0] ?? questions[0];
    setCurrentId(previous?.id);
    setShowQuestions(Boolean(draftMeta.currentQuestionId));
    const freshIntroPending = !draftMeta.timerState
      && session.mode === 'FULL_TEST'
      && !session.fullListeningAudioAssetId
      && steps.some((item) => item.part <= 4)
      && Boolean(session.directions?.some((d) => d.code === 'LISTENING_INTRO'));
    awaitingIntroExitRef.current = freshIntroPending;
    if (!freshIntroPending) {
      void updateDraftMeta({ timerState: seeded, curriculumContext: context });
    } else if (context) {
      void updateDraftMeta({ curriculumContext: context });
    }
    const snapshot = computeWallClockSnapshot(seeded, expiresAt, Date.now());
    if (!snapshot.isSessionExpired && !snapshot.isTimeUp) retrySave();
  }, [context, draftMeta, draftReady, expiresAt, launch, questions, retrySave, session, steps, updateDraftMeta]);

  const finish = useCallback((automatic = false) => {
    setConfirm(false);
    setNavigator(false);
    void submit({ atomicOnly: automatic }).then((result) => {
      if (result?.status === 'SUBMITTED') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
    });
  }, [submit]);

  const onTimeUp = useCallback(() => {
    setTimeUp(true);
    finish(true);
  }, [finish]);
  const onExpired = useCallback(() => {
    setConfirm(false);
    setNavigator(false);
    setExpired(true);
  }, []);

  const canEdit = useCallback(() => {
    if (timeUp || expired || isSubmitting || !clock) return false;
    const snapshot = computeWallClockSnapshot(clock, expiresAt, Date.now());
    return !snapshot.isSessionExpired && !snapshot.isTimeUp;
  }, [clock, expiresAt, expired, isSubmitting, timeUp]);

  const onToggleEliminate = useCallback((questionId: string, optionKey: string) => {
    setEliminatedByQuestion((prev) => {
      const existing = prev[questionId] ?? [];
      const next = existing.includes(optionKey)
        ? existing.filter((k) => k !== optionKey)
        : [...existing, optionKey];
      return { ...prev, [questionId]: next };
    });
  }, []);
  const onFlag = useCallback((id: string) => {
    if (!canEdit()) return;
    toggleFlag(id);
    void Haptics.selectionAsync().catch(() => undefined);
  }, [canEdit, toggleFlag]);

  const jump = useCallback((id: string, revealQuestion = true) => {
    const nextStep = steps.findIndex((item) => item.questions.some((question) => question.id === id));
    if (nextStep === -1) return;
    setCurrentId(id);
    setShowQuestions(revealQuestion);
    void updateDraftMeta({ currentStepIndex: nextStep, currentQuestionId: id });
  }, [steps, updateDraftMeta]);

  const isFullTestSession = session?.mode === 'FULL_TEST';
  const legacyFullAudioAssetId = isFullTestSession ? session?.fullListeningAudioAssetId ?? null : null;
  const queueEnabled = Boolean(
    session && session.status === 'OPEN' && isFullTestSession && !legacyFullAudioAssetId
    && steps.some((item) => item.part <= 4),
  );
  const isResumedSession = Boolean(
    draftReady && (
      (draftMeta.currentStepIndex ?? 0) > 0
      || Object.keys(answers).length > 0
      || Boolean(draftMeta.timerState)
    ),
  );
  const handleQueueNavigate = useCallback((_stepIndex: number, firstQuestionId: string) => {
    jump(firstQuestionId, true);
  }, [jump]);
  const queue = useToeicAudioQueue({
    session: session ?? initial,
    steps,
    enabled: queueEnabled,
    draftReady,
    isResumed: isResumedSession,
    currentStepId: step?.id ?? null,
    onAutoNavigateStep: handleQueueNavigate,
  });

  const practiced = usePracticeActivity(
    session?.status === 'OPEN' && clock && !timeUp && !expired && !isSubmitting ? session.id : undefined,
    queueEnabled && queue.hasStarted ? queue.controller : undefined,
  );
  const onAnswer = useCallback((id: string, key: string) => {
    if (!canEdit()) return;
    if (session?.mode === 'STUDY') {
      if (checkedFeedbackById[id]) return;
      practiced();
      void checkAnswer(id, key);
      void Haptics.selectionAsync().catch(() => undefined);
      return;
    }
    practiced();
    selectAnswer(id, key);
    void Haptics.selectionAsync().catch(() => undefined);
  }, [canEdit, checkAnswer, checkedFeedbackById, practiced, selectAnswer, session?.mode]);

  const navigateAndSyncAudio = useCallback((id: string, revealQuestion = true) => {
    jump(id, revealQuestion);
    if (!queueEnabled) return;
    const targetStep = steps.find((item) => item.questions.some((q) => q.id === id));
    if (!targetStep) return;
    if (targetStep.part <= 4) {
      queue.selectTrackForStep(targetStep.id, { autoPlay: queue.hasStarted && queue.controller.isPlaying });
    } else {
      queue.setAutoFollow(false);
      if (queue.activeTrack?.kind === 'direction') {
        queue.skipCurrentDirection();
      }
      void queue.controller.pause();
    }
  }, [jump, queue, queueEnabled, steps]);

  const showDirectionScreen = queueEnabled && queue.isDirectionActive && queue.activeTrack?.kind === 'direction'
    && (!step || step.part <= 4);
  const isIntroDirectionHold = showDirectionScreen && queue.activeTrack?.kind === 'direction'
    && queue.activeTrack.direction.code === 'LISTENING_INTRO';
  useEffect(() => {
    if (!draftReady || !session || session.status !== 'OPEN' || !clock) return;
    if (isIntroDirectionHold) return;
    if (queueEnabled && awaitingIntroExitRef.current) {
      awaitingIntroExitRef.current = false;
      const fresh = {
        ...createToeicClock({
          ...session,
          listeningDurationSeconds: session.listeningDurationSeconds ?? (launch.kind === 'CREATE_FULL_TEST' ? launch.listeningDurationSeconds : undefined),
          readingDurationSeconds: session.readingDurationSeconds ?? (launch.kind === 'CREATE_FULL_TEST' ? launch.readingDurationSeconds : undefined),
        }, undefined),
        startedAtEpochMs: Date.now(),
      };
      setClock(fresh);
      void updateDraftMeta({ timerState: fresh });
    }
  }, [clock, draftReady, isIntroDirectionHold, launch, queueEnabled, session, updateDraftMeta]);

  const sessionId = session?.id ?? '';
  const sessionDisabled = timeUp || isSubmitting;
  const controls = useMemo(() => ({
    sessionId, answers, flags: flaggedIds, currentId: currentId ?? '',
    disabled: sessionDisabled, onAnswer, onFlag,
    checkedFeedbackById, checkingQuestionId, eliminatedByQuestion, onToggleEliminate,
  }), [answers, checkedFeedbackById, checkingQuestionId, currentId, eliminatedByQuestion, flaggedIds, onAnswer, onFlag, onToggleEliminate, sessionDisabled, sessionId]);

  if (!session || !draftReady) return <Screen scroll={false}><LoadingState /></Screen>;
  if (session.status === 'SUBMITTED' && session.result) {
    return <ToeicReview session={session} flags={flaggedIds} context={context} />;
  }
  const navigateBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(sessionFallback(context));
  };
  if (session.status !== 'OPEN' || expired || Date.now() >= expiresAt) {
    return <Screen>
      <StudySessionHeader backLabel={t('settings.back')} onBack={navigateBack} title={session.title} />
      <EmptyState title={t('toeic.expired')} />
    </Screen>;
  }

  if (!questions.length) return <Screen>
    <StudySessionHeader backLabel={t('settings.back')} onBack={navigateBack} title={session.title} />
    <EmptyState title={t('toeic.noQuestions')} />
  </Screen>;

  const isFullTest = session.mode === 'FULL_TEST';
  const fullAudioAssetId = isFullTest ? session.fullListeningAudioAssetId ?? null : null;
  const activeListeningAudio = !fullAudioAssetId && !queueEnabled && step && step.part <= 4
    ? step.media.find((asset) => asset.role === 'audio')
    : undefined;
  const lastQuestion = index === questions.length - 1;
  const submitButton = <Button size="sm" variant={lastQuestion ? 'default' : 'ghost'}
    className="min-h-12" loading={isSubmitting} disabled={timeUp} onPress={() => setConfirm(true)}>{t('toeic.submit')}</Button>;
  const headerSubmitButton = <Button size="sm" variant="ghost"
    className="min-h-9 px-2" loading={isSubmitting} disabled={timeUp} onPress={() => setConfirm(true)}>{t('toeic.submit')}</Button>;
  const statusCounts = { unanswered: questions.length - Object.keys(answers).length, flagged: flaggedIds.size };
  const readyMinutes = clock?.totalDurationSeconds != null
    ? Math.max(1, Math.round(clock.totalDurationSeconds / 60))
    : 120;
  const handleExit = () => {
    void flushBeforeExit().finally(() => {
      void cache.invalidateQueries({ queryKey: queryKeys.assessment.sessions('toeic') }).catch(() => undefined);
      void cache.invalidateQueries({ queryKey: queryKeys.toeic.all() }).catch(() => undefined);
      navigateBack();
    });
  };
  return <Screen scroll={false} edges={['top']} padded={false} contentWidth="full" contentClassName="flex-1">
    {!step || !clock ? (
      <View className="min-h-0 flex-1 px-3 pt-2">
        <StudySessionHeader backLabel={t('settings.back')} title={session.title} onBack={handleExit} />
        <LoadingState />
      </View>
    ) : <View className="min-h-0 flex-1">
      <View className="min-h-12 flex-row items-center gap-1.5 border-b border-border px-2.5 py-1">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('settings.back')}
          hitSlop={8}
          onPress={handleExit}
          className="h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-muted"
        >
          <Icon icon={ArrowLeft} size={20} tone="foreground" accessible={false} />
        </Pressable>
        <View className="min-w-0 flex-1">
          <Text variant="body" numberOfLines={1} className="font-bold text-foreground">
            {showDirectionScreen && queue.activeTrack?.kind === 'direction'
              ? queue.activeTrack.direction.titleVi
              : t(toeicPartKey(step.part))}
          </Text>
          <Text variant="micro" numberOfLines={1} className="text-muted-foreground">
            {session.title}
          </Text>
        </View>
        <View className="shrink-0 flex-row items-center gap-1">
          {isIntroDirectionHold ? (
            <View className="min-h-9 flex-row items-center gap-1 rounded-full border border-border bg-surface px-2.5">
              <Icon icon={Clock} size="inline" tone="muted" />
              <Text variant="caption" numeric className="font-semibold text-foreground">
                {t('toeic.directionReady', { minutes: readyMinutes })}
              </Text>
            </View>
          ) : (
            <ToeicTimerPill state={clock} expiresAt={expiresAt} onTimeUp={onTimeUp} onExpired={onExpired} />
          )}
          {!lastQuestion && headerSubmitButton}
        </View>
      </View>
      <View className="min-h-0 flex-1 gap-1.5 px-2.5 pt-1.5">
      {context ? <CurriculumStudyBanner context={context} /> : null}
      {timeUp && !submitError && <AlertBanner tone="warning" message={t('toeic.timeUp')} />}
      {submitError ? <View className="gap-1.5">
        <AlertBanner tone="error" message={t(toeicErrorKey(submitError), { seconds: submitError instanceof ApiError ? submitError.retryAfterSeconds ?? 30 : 30 })} />
        <Button size="sm" variant="outline" loading={isSubmitting} onPress={() => finish(timeUp)}>{t('toeic.retrySubmit')}</Button>
      </View> : (saveState === 'offline' || saveState === 'rateLimited' || saveState === 'error') && !timeUp
        ? <View className="flex-row items-center gap-1.5">
          <View className="flex-1"><AlertBanner tone="warning" message={t(saveState === 'offline' ? 'toeic.offline' : toeicErrorKey(saveError), {
            seconds: saveError?.retryAfterSeconds ?? 30,
          })} /></View>
          {saveState !== 'offline' && <Button size="sm" variant="outline" onPress={retrySave}>{t('common:actions.retry')}</Button>}
        </View> : null}
      {fullAudioAssetId ? (
        <ToeicAudioBar
          key={fullAudioAssetId}
          sessionId={session.id}
          assetId={fullAudioAssetId}
          variant="exam"
          title={t('toeic.fullAudioTitle')}
          cues={session.fullListeningAudioCues}
        />
      ) : null}
      {showDirectionScreen && queue.activeTrack?.kind === 'direction' ? (
        <ToeicDirectionScreen
          sessionId={session.id}
          direction={queue.activeTrack.direction}
          controller={queue.controller}
          onRetryAudio={queue.retry}
          onSkip={queue.skipCurrentDirection}
        />
      ) : (
        <>
          {queueEnabled && step.part <= 4 ? (
            <View className="gap-2">
              <AudioPlayerBar
                controller={queue.controller}
                onRetry={queue.retry}
                variant="exam"
                title={queue.playingStepQuestionNumber != null
                  ? t('toeic.examAudioPlaying', { number: queue.playingStepQuestionNumber })
                  : undefined}
              />
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <Chip
                  label={t('toeic.autoFollowShort')}
                  icon={<Icon icon={queue.autoFollow ? Link2 : Unlink2} size="inline" tone={queue.autoFollow ? 'primaryForeground' : 'muted'} />}
                  selected={queue.autoFollow}
                  onPress={() => queue.setAutoFollow(!queue.autoFollow)}
                />
                {queue.activeTrack?.kind === 'step' && queue.activeTrack.stepId !== step.id ? (
                  <Chip
                    label={t('toeic.jumpToPlaying', { number: queue.activeTrack.firstQuestion })}
                    icon={<Icon icon={Headphones} size="inline" tone="primaryForeground" />}
                    selected
                    onPress={() => {
                      const targetId = queue.activeTrack?.kind === 'step' ? queue.activeTrack.questionIds[0] : undefined;
                      if (targetId) jump(targetId, true);
                    }}
                  />
                ) : activeListeningAudio === undefined
                  && step.media.some((m) => m.role === 'audio')
                  && !(queue.activeTrack?.kind === 'step' && queue.activeTrack.stepId === step.id && queue.controller.isPlaying) ? (
                  <Button
                    size="xs"
                    shape="pill"
                    variant="soft"
                    leftIcon={<Icon icon={Play} size="inline" tone="primary" />}
                    onPress={() => queue.selectTrackForStep(step.id, { autoPlay: true })}
                  >
                    {t('toeic.playThisStep')}
                  </Button>
                ) : null}
              </View>
            </View>
          ) : null}
          {!session.directions?.length && step.part >= 1 && step.part <= 4 ? (
            <View className="rounded-lg border border-border bg-surface px-3 py-2">
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: directionsOpen }}
                onPress={() => setDirectionsOpen((value) => !value)}
                className="min-h-9 flex-row items-center justify-between gap-2 active:opacity-80"
              >
                <Text variant="caption" className="font-semibold text-foreground">
                  {t('toeic.directionsTitle', { part: step.part })}
                </Text>
                <Icon icon={directionsOpen ? ChevronUp : ChevronDown} size="inline" tone="muted" />
              </Pressable>
              {directionsOpen ? (
                <Text variant="caption" className="pt-1 text-muted-foreground">
                  {t(`toeic.directions.${step.part as 1 | 2 | 3 | 4}`)}
                </Text>
              ) : null}
            </View>
          ) : null}
          {activeListeningAudio ? (
            <ToeicAudioBar
              sessionId={session.id}
              assetId={activeListeningAudio.assetId}
              variant={isFullTest ? 'exam' : 'study'}
              prefetch={prefetch}
            />
          ) : null}
          {step.part >= 6 && step.group ? <ToeicReadingGroupStep key={step.id} step={{ ...step, group: step.group }} controls={controls}
            showQuestions={showQuestions} onShowQuestions={setShowQuestions} onJump={jump}
            fontStep={fontStep} onFontStepChange={setFontStep}
            highlightsByDoc={highlightsByDoc} onHighlightsChange={handleHighlightsChange} />
            : step.part <= 4 ? <ToeicListeningStep key={step.id} step={step} controls={controls} exam={isFullTest} prefetch={prefetch} showInlineAudio={false} />
              : <ToeicScrollableQuestions key={step.id} questions={step.questions} controls={controls} />}
        </>
      )}
      </View>
    </View>}
    <ActionFooter fullBleed={false}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="ghost" className="min-h-12" disabled={showDirectionScreen || index <= 0} onPress={() => {
          const prev = questions[index - 1]!;
          navigateAndSyncAudio(prev.id, prev.groupId === questions[index]?.groupId ? showQuestions : true);
        }}>{t('toeic.prev')}</Button>
        <Button size="sm" variant="ghost" className="min-h-12" accessibilityLabel={t('toeic.navigator')}
          leftIcon={<Icon icon={LayoutGrid} size="inline" tone="muted" />}
          onPress={() => setNavigator(true)}>{`${index + 1}/${questions.length}`}</Button>
        {lastQuestion ? submitButton : <Button size="sm" className="min-h-12" disabled={timeUp || isSubmitting}
          onPress={() => {
            if (showDirectionScreen) {
              queue.skipCurrentDirection();
              return;
            }
            const next = questions[index + 1]!;
            navigateAndSyncAudio(next.id, next.groupId === questions[index]?.groupId && showQuestions);
          }}>{t('toeic.next')}</Button>}
      </View>
    </ActionFooter>
    <ToeicQuestionNavigatorSheet open={navigator} onClose={() => setNavigator(false)} questions={questions}
      answers={answers} flags={flaggedIds} currentId={currentId} onJump={navigateAndSyncAudio} />
    <Dialog open={confirm} onClose={() => setConfirm(false)} title={t('toeic.confirmSubmit')}
      footer={<Button onPress={() => finish()}>{t('toeic.submit')}</Button>}>
      <Text numeric>{t('toeic.confirmCounts', statusCounts)}</Text>
    </Dialog>
  </Screen>;
}

function ToeicReview({ session, flags, context }: {
  session: AssessmentSessionView;
  flags: ReadonlySet<string>;
  context?: CurriculumContext;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const target = gate?.status === 'ready' ? gate.profile.profile?.toeicTargetScore : null;
  const progress = useToeicReviewProgress(getMobileEnv().coreApiUrl, learnerId, session.id);
  const [focus, setFocus] = useState<ReviewFocus | null>(null);
  const model = useMemo(() => buildToeicReviewModel(session.result), [session.result]);
  const openFocus = useCallback((filter: 'all' | 'missed', part?: number, id?: string) => setFocus({ filter, part, id }), []);
  function retry(kind: 'wrong' | 'weak') {
    if (!session.catalogId) return;
    const selection = kind === 'wrong' ? { placementIds: expandWrongPlacementsToCompleteGroups(session.result) } : { parts: model.weakParts };
    router.push(buildToeicSessionRoute({ kind: 'CREATE_DRILL', testId: session.catalogId, ...selection }));
  }
  if (!session.result) return null;
  return <Screen scroll={false} edges={focus ? ['top'] : ['top', 'bottom']} contentWidth="catalog" contentClassName="gap-2">
    <StudySessionHeader title={focus ? t('toeic.review') : session.title} backLabel={t('settings.back')}
      onBack={() => {
        if (focus) setFocus(null);
        else if (router.canGoBack()) router.back();
        else router.replace(sessionFallback(context));
      }} />
    {focus ? <ToeicFocusedReview focus={focus} setFocus={setFocus} session={session} model={model} flags={flags}
      reviewed={progress.ids} reviewReady={progress.ready} onToggle={progress.toggle} autoTranscript={progress.autoTranscript}
      onAutoTranscript={progress.toggleTranscript} />
      : <ToeicReviewOverview result={session.result} model={model} target={target} flags={flags} reviewed={progress.ids}
        canRetry={Boolean(session.catalogId)}
        onFocus={openFocus} onRetry={retry} curriculum={context ? <CurriculumNextStepBar context={context}
          matchesOutcome={path => resolveToeicCurriculumStatus(context, session) && path.sections
            .some(section => section.items.some(item => item.id === context.itemId && item.contentReferenceId === session.catalogId))} />
          : undefined} />}
  </Screen>;
}
