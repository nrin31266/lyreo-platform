import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  LayoutGrid,
  MinusCircle,
  RotateCcw,
  XCircle,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, ScrollView, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { StudyProgress } from '@/components/study/study-progress';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Mascot, type MascotMood } from '@/components/ui/mascot';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AssessmentQuestionSheet } from '@/features/assessment/components/assessment-question-sheet';
import { DifficultyLevelBadge } from '@/features/assessment/components/difficulty-level-badge';
import { getAssessmentSession } from '@/features/assessment/assessment-api';
import type {
  AssessmentFeedback,
  AssessmentSessionView,
} from '@/features/assessment/assessment-types';
import { useAssessmentSessionController } from '@/features/assessment/use-assessment-session';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { buildGrammarQuizRoute, type GrammarQuizLaunch } from '@/navigation/grammar-route';
import { buildLexiconSearchRoute } from '@/navigation/routes';
import { spacing } from '@/theme';
import { GrammarQuestionCard } from './components/grammar-question-card';
import { GrammarReviewCard } from './components/grammar-review-card';
import {
  startGrammarDifficultySession,
  startGrammarSession,
} from './grammar-api';
import { readGrammarCurriculumStatus } from './grammar-curriculum';
import { grammarErrorKey } from './grammar-presentation';

type ReviewFilter = 'all' | 'wrong' | 'correct' | 'skipped';

function reviewBandForAccuracy(accuracy: number): {
  mascot: MascotMood;
  ringTone: 'success' | 'primary' | 'warning';
  messageKey:
    | 'grammar.review.bandExcellent'
    | 'grammar.review.bandGood'
    | 'grammar.review.bandProgress'
    | 'grammar.review.bandKeepGoing';
} {
  if (accuracy >= 90) {
    return { mascot: 'trophy', ringTone: 'success', messageKey: 'grammar.review.bandExcellent' };
  }
  if (accuracy >= 70) {
    return { mascot: 'celebrate', ringTone: 'success', messageKey: 'grammar.review.bandGood' };
  }
  if (accuracy >= 50) {
    return { mascot: 'flexing', ringTone: 'primary', messageKey: 'grammar.review.bandProgress' };
  }
  return { mascot: 'coffee-study', ringTone: 'warning', messageKey: 'grammar.review.bandKeepGoing' };
}

export function GrammarSessionScreen({ launch }: { launch: GrammarQuizLaunch }) {
  const { t } = useTranslation(['mobile', 'common']);
  const router = useRouter();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const reducedMotion = useReducedMotion();

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const quizScrollRef = useRef<ScrollView>(null);
  const reviewListRef = useRef<FlatList<AssessmentFeedback>>(null);

  const [createdSession, setCreatedSession] = useState<AssessmentSessionView | null>(null);
  const [createStatus, setCreateStatus] = useState<'idle' | 'loading' | 'error'>(
    launch.kind === 'RESUME' ? 'idle' : 'loading',
  );
  const [createError, setCreateError] = useState<unknown>(null);
  const [createAttempt, setCreateAttempt] = useState(0);
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
    setCreatedSession(null);
    setCreateError(null);
    setUpgradeError(null);
    setCreateStatus(launch.kind === 'RESUME' ? 'idle' : 'loading');
  }, [launch]);

  useEffect(() => {
    if (launch.kind === 'RESUME') return;
    let cancelled = false;
    setCreateStatus('loading');
    setCreateError(null);

    const run = async () => {
      try {
        const started =
          launch.kind === 'CREATE_DIFFICULTY'
            ? await startGrammarDifficultySession(client, {
                level: launch.level,
                limit: launch.limit,
                mode: launch.mode,
                idempotencyKey: idempotencyKeyRef.current,
              })
            : await startGrammarSession(client, {
                kind: launch.catalogKind,
                id: launch.catalogId,
                limit: launch.limit,
                mode: launch.mode,
                subtopicIds: launch.subtopicIds,
                idempotencyKey: idempotencyKeyRef.current,
              });
        if (cancelled) return;
        queryClient.setQueryData(queryKeys.assessment.session(started.id), started);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.assessment.sessions('grammar'),
        });
        setCreatedSession(started);
        setCreateStatus('idle');
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403) {
          setUpgradeError(err);
        }
        setCreateError(err);
        setCreateStatus('error');
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [client, createAttempt, launch, queryClient]);

  const resumeQuery = useQuery({
    queryKey: queryKeys.assessment.session(
      launch.kind === 'RESUME' ? launch.sessionId : 'none',
    ),
    queryFn: ({ signal }) =>
      getAssessmentSession(client, (launch as { sessionId: string }).sessionId, signal),
    enabled: launch.kind === 'RESUME',
  });

  const initialSession =
    launch.kind === 'RESUME' ? (resumeQuery.data ?? null) : createdSession;

  const controller = useAssessmentSessionController(initialSession);
  const activeSession = controller.session;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>('all');

  useEffect(() => {
    if (!activeSession) {
      setCurrentIndex(0);
    } else if (activeSession.mode === 'STUDY' && activeSession.status === 'OPEN') {
      const checkedIds = new Set((activeSession.checkedFeedback ?? []).map((item) => item.id));
      const nextUnchecked = activeSession.questions.findIndex((q) => !checkedIds.has(q.id));
      setCurrentIndex(nextUnchecked >= 0 ? nextUnchecked : 0);
    } else {
      setCurrentIndex(0);
    }
    setReviewFilter('all');
    setConfirmSubmitOpen(false);
    setNavigatorOpen(false);
  }, [activeSession?.id]);

  useEffect(() => {
    quizScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [currentIndex]);

  const curriculumContext =
    launch.kind === 'CREATE_DIFFICULTY' ? undefined : launch.curriculumContext;

  const curriculumPathQuery = useQuery({
    queryKey: queryKeys.curriculum.path(curriculumContext?.pathId ?? 'none'),
    queryFn: ({ signal }) =>
      client.request(
        `/api/v1/curriculum/paths/${encodeURIComponent(curriculumContext!.pathId)}`,
        { signal },
      ),
    enabled: Boolean(curriculumContext && activeSession?.status === 'SUBMITTED'),
  });

  const handleBack = useCallback(async () => {
    await controller.flushBeforeExit();
    void queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions('grammar') }).catch(() => undefined);
    router.back();
  }, [controller, queryClient, router]);

  const handleSelectOption = useCallback(
    (questionId: string, optionKey: string) => {
      if (activeSession?.mode === 'STUDY') {
        void controller.checkAnswer(questionId, optionKey).then((feedback) => {
          if (feedback) {
            void Haptics.notificationAsync(
              feedback.correct
                ? Haptics.NotificationFeedbackType.Success
                : Haptics.NotificationFeedbackType.Warning,
            ).catch(() => undefined);
          }
        });
        return;
      }
      controller.selectAnswer(questionId, optionKey);
      void Haptics.selectionAsync().catch(() => undefined);
    },
    [activeSession?.mode, controller],
  );

  const handleConfirmSubmit = useCallback(async () => {
    setConfirmSubmitOpen(false);
    const submitted = await controller.submit();
    if (submitted?.status === 'SUBMITTED') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => undefined,
      );
    }
  }, [controller]);

  const handleRetrySameSetup = useCallback(() => {
    if (launch.kind === 'RESUME') {
      router.back();
      return;
    }
    router.replace(buildGrammarQuizRoute(launch));
  }, [launch, router]);

  const handleSelectReviewFilter = useCallback((nextFilter: ReviewFilter) => {
    setReviewFilter(nextFilter);
    reviewListRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const isBootLoading =
    launch.kind === 'RESUME' ? resumeQuery.isLoading : createStatus === 'loading';
  const bootError = launch.kind === 'RESUME' ? resumeQuery.error : createError;

  if (isBootLoading && !activeSession) {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => router.back()} />
        <LoadingState label={t('grammar.preparingSession')} />
      </Screen>
    );
  }

  if (bootError && !activeSession) {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => router.back()} />
        <ErrorState
          message={t(grammarErrorKey(bootError))}
          correlationId={bootError instanceof ApiError ? bootError.correlationId : undefined}
          onRetry={() => {
            if (launch.kind === 'RESUME') {
              void resumeQuery.refetch();
            } else {
              setCreateAttempt((n) => n + 1);
            }
          }}
        />
        <UpgradePromptSheet
          open={Boolean(upgradeError)}
          onClose={() => setUpgradeError(null)}
          error={upgradeError}
          featureLabel={launch.kind !== 'RESUME' ? launch.title : undefined}
        />
      </Screen>
    );
  }

  if (!activeSession) {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader backLabel={t('settings.back')} onBack={() => router.back()} />
        <EmptyState
          title={t('grammar.emptyTitle')}
          message={t('grammar.emptyMessage')}
          icon={<Mascot mood="empty-chest" size="sm" />}
        />
      </Screen>
    );
  }

  if (activeSession.status === 'EXPIRED') {
    return (
      <Screen edges={['top', 'bottom']} contentWidth="reading">
        <StudySessionHeader
          backLabel={t('settings.back')}
          title={activeSession.title}
          onBack={() => router.back()}
        />
        <View className="items-start gap-4 rounded-lg border border-border bg-surface p-5">
          <Mascot mood="sleeping" size="md" />
          <View className="gap-1">
            <Text variant="h2" accessibilityRole="header">
              {t('assessment.expiredTitle')}
            </Text>
            <Text className="leading-6 text-muted-foreground">
              {t('assessment.expiredMessage')}
            </Text>
          </View>
          <View className="w-full gap-2">
            {launch.kind !== 'RESUME' ? (
              <Button onPress={handleRetrySameSetup}>
                {t('grammar.startFreshSession')}
              </Button>
            ) : null}
            <Button variant="outline" onPress={() => router.back()}>
              {t('settings.back')}
            </Button>
          </View>
        </View>
      </Screen>
    );
  }

  // Review mode (SUBMITTED)
  if (activeSession.status === 'SUBMITTED' && activeSession.result) {
    const result = activeSession.result;
    const allFeedback = result.questions;
    const wrongCount = allFeedback.filter((q) => !q.correct && Boolean(q.answer)).length;
    const correctCount = allFeedback.filter((q) => q.correct).length;
    const skippedCount = allFeedback.filter((q) => !q.answer).length;
    const band = reviewBandForAccuracy(result.accuracyPercent);

    const filteredFeedback = allFeedback.filter((q) => {
      if (reviewFilter === 'wrong') return !q.correct && Boolean(q.answer);
      if (reviewFilter === 'correct') return q.correct;
      if (reviewFilter === 'skipped') return !q.answer;
      return true;
    });

    const curriculumStatus =
      curriculumContext && curriculumPathQuery.data
        ? readGrammarCurriculumStatus(
            curriculumPathQuery.data,
            curriculumContext,
            activeSession,
          )
        : null;

    const reviewHeader = (
      <View className="gap-4 pb-3">
        <StudySessionHeader
          backLabel={t('settings.back')}
          title={activeSession.title}
          onBack={() => router.back()}
        />

        <View className="gap-4 rounded-lg border border-border bg-surface p-5">
          <View className="flex-row items-center gap-4">
            <ProgressRing
              value={result.accuracyPercent}
              size={76}
              tone={band.ringTone}
              accessibilityLabel={t('assessment.accuracySummary', {
                accuracy: result.accuracyPercent,
              })}
            />
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="h2" accessibilityRole="header" className="text-foreground">
                {t(band.messageKey)}
              </Text>
              <Text variant="h1" numeric className="text-foreground">
                {t('assessment.scoreFraction', {
                  correct: result.correct,
                  total: result.total,
                })}
              </Text>
              <Text variant="caption" numeric className="text-muted-foreground">
                {t('assessment.accuracySummary', {
                  accuracy: result.accuracyPercent,
                })}
              </Text>
            </View>
            <Mascot mood={band.mascot} size="md" />
          </View>

          <View className="flex-row flex-wrap gap-2">
            <Badge
              tone="success"
              label={t('grammar.review.correctCount', { count: correctCount })}
              icon={<Icon icon={CheckCircle2} size="inline" tone="success" accessible={false} importantForAccessibility="no" />}
            />
            <Badge
              tone="destructive"
              label={t('grammar.review.wrongCount', { count: wrongCount })}
              icon={<Icon icon={XCircle} size="inline" tone="destructive" accessible={false} importantForAccessibility="no" />}
            />
            <Badge
              tone="warning"
              label={t('grammar.review.skippedCount', { count: skippedCount })}
              icon={<Icon icon={MinusCircle} size="inline" tone="warning" accessible={false} importantForAccessibility="no" />}
            />
          </View>

          {curriculumStatus === 'completed' ? (
            <Badge
              tone="success"
              label={t('grammar.curriculumCompleted')}
              icon={<Icon icon={CheckCircle2} size="inline" tone="success" accessible={false} importantForAccessibility="no" />}
            />
          ) : null}

          <View className="flex-row flex-wrap gap-2">
            {launch.kind !== 'RESUME' ? (
              <Button
                className="flex-1"
                leftIcon={<Icon icon={RotateCcw} size="inline" tone="primaryForeground" />}
                onPress={handleRetrySameSetup}
              >
                {t('grammar.retryQuiz')}
              </Button>
            ) : null}
            <Button
              className="flex-1"
              variant="outline"
              onPress={() => router.back()}
            >
              {t('settings.back')}
            </Button>
          </View>
        </View>

        <View className="flex-row flex-wrap gap-2">
          <Chip
            label={t('grammar.review.filterAll', { count: allFeedback.length })}
            selected={reviewFilter === 'all'}
            onPress={() => handleSelectReviewFilter('all')}
          />
          <Chip
            label={t('grammar.review.filterWrong', { count: wrongCount })}
            selected={reviewFilter === 'wrong'}
            onPress={() => handleSelectReviewFilter('wrong')}
          />
          <Chip
            label={t('grammar.review.filterCorrect', { count: correctCount })}
            selected={reviewFilter === 'correct'}
            onPress={() => handleSelectReviewFilter('correct')}
          />
          {skippedCount > 0 ? (
            <Chip
              label={t('grammar.review.filterSkipped', { count: skippedCount })}
              selected={reviewFilter === 'skipped'}
              onPress={() => handleSelectReviewFilter('skipped')}
            />
          ) : null}
        </View>
      </View>
    );

    return (
      <Screen scroll={false} edges={['top', 'bottom']} contentWidth="reading">
        <FlatList
          ref={reviewListRef}
          data={filteredFeedback}
          keyExtractor={(item) => item.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: spacing.lg, gap: spacing.control, flexGrow: 1 }}
          ListHeaderComponent={reviewHeader}
          renderItem={({ item }) => (
            <GrammarReviewCard feedback={item} sessionTitle={activeSession.title} />
          )}
          ListEmptyComponent={
            <EmptyState
              title={t('grammar.review.emptyFilterTitle')}
              message={t('grammar.review.emptyFilterMessage')}
            />
          }
        />
      </Screen>
    );
  }

  // Active quiz mode (OPEN)
  const isStudyMode = activeSession.mode === 'STUDY';
  const questions = activeSession.questions;
  const safeIndex = Math.min(Math.max(0, currentIndex), Math.max(0, questions.length - 1));
  const currentQuestion = questions[safeIndex];
  const answeredCount = questions.filter((q) => Boolean(controller.answers[q.id])).length;
  const unansweredCount = questions.length - answeredCount;
  const isLast = safeIndex >= questions.length - 1;
  const isFlagged = currentQuestion ? controller.flaggedIds.has(currentQuestion.id) : false;
  const currentCheckedFeedback = currentQuestion
    ? controller.checkedFeedbackById[currentQuestion.id]
    : undefined;
  const isCheckingCurrent = Boolean(
    currentQuestion && controller.checkingQuestionId === currentQuestion.id,
  );

  const selectedOptionKey = currentQuestion ? controller.answers[currentQuestion.id] : undefined;
  const selectedOptionText = currentQuestion && selectedOptionKey
    ? currentQuestion.options.find((opt) => opt.key === selectedOptionKey)?.text ?? null
    : null;

  const saveLabelKey = (() => {
    switch (controller.saveState) {
      case 'saving':
        return 'assessment.saveState.saving' as const;
      case 'saved':
        return 'assessment.saveState.saved' as const;
      case 'offline':
        return 'assessment.saveState.offline' as const;
      case 'rateLimited':
        return 'assessment.saveState.rateLimited' as const;
      case 'error':
        return 'assessment.saveState.error' as const;
      default:
        return null;
    }
  })();

  const saveTone =
    controller.saveState === 'error' || controller.saveState === 'rateLimited'
      ? ('destructive' as const)
      : controller.saveState === 'offline'
        ? ('warning' as const)
        : ('default' as const);

  const onPressSubmit = () => {
    if (unansweredCount > 0) {
      setConfirmSubmitOpen(true);
    } else {
      void handleConfirmSubmit();
    }
  };

  return (
    <Screen scroll={false} edges={['top']} contentWidth="reading">
      <View className="flex-1 gap-3">
        <View className="flex-row items-center justify-between gap-2">
          <View className="min-w-0 flex-1">
            <StudySessionHeader
              backLabel={t('settings.back')}
              title={activeSession.title}
              onBack={() => void handleBack()}
            />
          </View>
          <View className="flex-row items-center gap-1">
            {currentQuestion ? (
              <IconButton
                accessibilityLabel={
                  isFlagged ? t('assessment.unflagQuestion') : t('assessment.flagQuestion')
                }
                icon={
                  <Icon
                    icon={Flag}
                    tone={isFlagged ? 'warning' : 'muted'}
                  />
                }
                onPress={() => controller.toggleFlag(currentQuestion.id)}
              />
            ) : null}
            <IconButton
              accessibilityLabel={t('assessment.openQuestionNavigator')}
              icon={<Icon icon={LayoutGrid} tone="primary" />}
              onPress={() => setNavigatorOpen(true)}
            />
          </View>
        </View>

        {curriculumContext?.sectionTitle ? (
          <View className="rounded-lg bg-primary-subtle px-3 py-2">
            <Text variant="caption" className="font-medium text-primary-subtle-foreground">
              {curriculumContext.sectionTitle}
            </Text>
          </View>
        ) : null}

        <View className="gap-2">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text variant="caption" numeric className="font-semibold text-primary">
                {t('grammar.questionProgressLabel', {
                  current: safeIndex + 1,
                  total: questions.length,
                })}
              </Text>
              <DifficultyLevelBadge level={currentQuestion?.difficultyLevel} />
              {isStudyMode ? (
                <Badge tone="info" label={t('grammar.studyModes.STUDY')} />
              ) : null}
            </View>
            {saveLabelKey ? (
              <Badge tone={saveTone} label={t(saveLabelKey)} />
            ) : null}
          </View>

          <StudyProgress
            current={answeredCount}
            total={questions.length}
            label={t('assessment.answeredSummary', {
              answered: answeredCount,
              total: questions.length,
            })}
            compactLabel={`${answeredCount}/${questions.length}`}
          />
        </View>

        <ScrollView
          ref={quizScrollRef}
          className="flex-1"
          contentContainerStyle={{ gap: spacing.control, paddingBottom: spacing.md }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {controller.saveState === 'error' ? (
            <View className="flex-row items-center justify-between gap-2 rounded-lg bg-destructive-subtle px-3 py-2">
              <Text variant="caption" className="min-w-0 flex-1 text-destructive-subtle-foreground">
                {t('assessment.saveErrorMessage')}
              </Text>
              <Button size="sm" variant="outline" onPress={controller.retrySave}>
                {t('common:actions.retry')}
              </Button>
            </View>
          ) : null}

          {controller.checkError ? (
            <ErrorState
              message={t(grammarErrorKey(controller.checkError))}
              correlationId={
                controller.checkError instanceof ApiError
                  ? controller.checkError.correlationId
                  : undefined
              }
            />
          ) : null}

          {controller.submitError ? (
            <ErrorState
              message={t(grammarErrorKey(controller.submitError))}
              correlationId={
                controller.submitError instanceof ApiError
                  ? controller.submitError.correlationId
                  : undefined
              }
              onRetry={() => void handleConfirmSubmit()}
            />
          ) : null}

          {currentQuestion ? (
            <GrammarQuestionCard
              question={currentQuestion}
              selectedOptionKey={selectedOptionKey}
              selectedOptionText={selectedOptionText}
              checkedFeedback={isStudyMode ? currentCheckedFeedback : undefined}
              isChecking={isCheckingCurrent}
              disabled={controller.isSubmitting}
              reducedMotion={reducedMotion}
              onSelectOption={handleSelectOption}
              onOpenLexicon={() => router.push(buildLexiconSearchRoute())}
            />
          ) : null}
        </ScrollView>
      </View>

      <ActionFooter>
        <View className="flex-row items-center gap-2">
          <Button
            variant="outline"
            className="flex-1"
            disabled={safeIndex === 0 || controller.isSubmitting}
            leftIcon={<Icon icon={ChevronLeft} size="inline" tone="foreground" />}
            onPress={() => setCurrentIndex((idx) => Math.max(0, idx - 1))}
          >
            {t('grammar.prevQuestion')}
          </Button>
          {isLast ? (
            <Button
              className="flex-1"
              loading={controller.isSubmitting}
              onPress={onPressSubmit}
            >
              {isStudyMode ? t('grammar.instant.finishSummary') : t('grammar.submitQuiz')}
            </Button>
          ) : (
            <Button
              className="flex-1"
              variant={isStudyMode && !currentCheckedFeedback ? 'outline' : 'default'}
              disabled={controller.isSubmitting}
              rightIcon={
                <Icon
                  icon={ChevronRight}
                  size="inline"
                  tone={isStudyMode && !currentCheckedFeedback ? 'foreground' : 'primaryForeground'}
                />
              }
              onPress={() => setCurrentIndex((idx) => Math.min(questions.length - 1, idx + 1))}
            >
              {t('grammar.nextQuestion')}
            </Button>
          )}
        </View>
        {!isLast && (!isStudyMode || answeredCount > 0) ? (
          <Button
            variant="ghost"
            size="sm"
            loading={controller.isSubmitting}
            onPress={onPressSubmit}
          >
            {isStudyMode ? t('grammar.instant.finishSummary') : t('grammar.submitEarly')}
          </Button>
        ) : null}
      </ActionFooter>

      {currentQuestion ? (
        <AssessmentQuestionSheet
          open={navigatorOpen}
          onClose={() => setNavigatorOpen(false)}
          questions={questions}
          currentQuestionId={currentQuestion.id}
          answers={controller.answers}
          flaggedIds={controller.flaggedIds}
          checkedFeedbackById={isStudyMode ? controller.checkedFeedbackById : undefined}
          onSelectQuestion={(id) => {
            const targetIndex = questions.findIndex((q) => q.id === id);
            if (targetIndex >= 0) setCurrentIndex(targetIndex);
          }}
        />
      ) : null}

      <Dialog
        open={confirmSubmitOpen}
        onClose={() => setConfirmSubmitOpen(false)}
        title={t('grammar.confirmSubmitTitle')}
        footer={
          <View className="flex-row gap-2 pt-2">
            <Button
              variant="outline"
              className="flex-1"
              onPress={() => setConfirmSubmitOpen(false)}
            >
              {t('grammar.continueQuiz')}
            </Button>
            <Button
              className="flex-1"
              loading={controller.isSubmitting}
              onPress={() => void handleConfirmSubmit()}
            >
              {t('grammar.submitQuiz')}
            </Button>
          </View>
        }
      >
        <Text className="leading-6 text-muted-foreground">
          {t('grammar.confirmSubmitUnanswered', { count: unansweredCount })}
        </Text>
      </Dialog>
    </Screen>
  );
}
