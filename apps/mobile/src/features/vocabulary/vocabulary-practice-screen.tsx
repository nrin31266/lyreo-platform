import { Check, ChevronDown, ChevronLeft, ChevronRight, Eye, LayoutGrid, SlidersHorizontal, Volume2, VolumeX, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, Pressable, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView, type KeyboardAwareScrollViewRef } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { QuestionGrid } from '@/components/study/question-grid';
import { StudyProgress } from '@/components/study/study-progress';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import {
  APP_ROUTES,
  buildCurriculumPathRoute,
  buildVocabularyFlashcardRoute,
  buildVocabularyPackRoute,
  buildVocabularyUnitRoute,
} from '@/navigation/routes';
import {
  buildVocabularyGuessRoute,
} from '@/navigation/vocabulary-guess-route';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  type PracticeLaunch,
} from '@/navigation/vocabulary-practice-route';
import { getVocabularyPack, getVocabularyUnit } from './study-api';
import { studyErrorKey } from './study-presentation';
import type { PracticeMode } from './study-types';
import { PracticeQuestionCard } from './components/practice-question-card';
import { PracticeSetup } from './components/practice-setup';
import { PracticeSummary } from './components/practice-summary';
import { StudyFailure, StudyLoading } from './components/study-shared';
import { SwitchModeSheet } from './components/switch-mode-sheet';
import { useVocabularyPracticeSession } from './use-vocabulary-practice-session';

export function VocabularyPracticeScreen({ launch }: { launch: PracticeLaunch | null }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();

  const engine = useVocabularyPracticeSession(launch);
  const {
    session,
    status,
    loadError,
    answers,
    lockedIds,
    checkedFeedbackById,
    saveState,
    saveError,
    checkingId,
    checkError,
    submitting,
    submitError,
  } = engine;

  const [index, setIndex] = useState(0);
  const [gridOpen, setGridOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [autoPlayAudio, setAutoPlayAudio] = useState(true);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [switchModeError, setSwitchModeError] = useState<unknown>(null);
  const [confirm, setConfirm] = useState<'SUBMIT' | null>(null);
  const deadline = session?.status === 'OPEN' ? Date.parse(session.expiresAt) : undefined;
  const [expiredDeadline, setExpiredDeadline] = useState<number>();

  const scrollRef = useRef<KeyboardAwareScrollViewRef>(null);

  useEffect(() => {
    if (deadline == null || !Number.isFinite(deadline)) return;
    let timer: ReturnType<typeof setTimeout>;
    function schedule(expiry: number) {
      clearTimeout(timer);
      const remaining = expiry - Date.now();
      if (remaining <= 0) setExpiredDeadline(expiry);
      else timer = setTimeout(() => schedule(expiry), Math.min(remaining, 2_147_483_647));
    }
    schedule(deadline);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') schedule(deadline);
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, [deadline]);

  useEffect(() => {
    if (!session) return;
    const firstUnchecked = session.questions.findIndex((q) => !q.checked && !answers[q.id]);
    setIndex(firstUnchecked >= 0 ? firstUnchecked : 0);
  }, [session?.id]);

  // Fetch scope availability for the in-session Mode Switcher
  const unitQuery = useQuery({
    queryKey: queryKeys.vocabulary.unit(session?.unitId ?? (launch?.kind === 'CREATE' && launch.input.scope.type === 'UNIT' ? launch.input.scope.id : '')),
    enabled: Boolean(session?.unitId || (launch?.kind === 'CREATE' && launch.input.scope.type === 'UNIT')),
    queryFn: ({ signal }) =>
      getVocabularyUnit(
        client,
        session?.unitId ?? (launch?.kind === 'CREATE' ? launch.input.scope.id : ''),
        signal,
      ),
    retry: false,
  });
  const packQuery = useQuery({
    queryKey: queryKeys.vocabulary.pack(session?.packId ?? (launch?.kind === 'CREATE' && launch.input.scope.type === 'PACK' ? launch.input.scope.id : '')),
    enabled: Boolean(!session?.unitId && (session?.packId || (launch?.kind === 'CREATE' && launch.input.scope.type === 'PACK'))),
    queryFn: ({ signal }) =>
      getVocabularyPack(
        client,
        session?.packId ?? (launch?.kind === 'CREATE' ? launch.input.scope.id : ''),
        signal,
      ),
    retry: false,
  });
  const availability = unitQuery.data?.modeAvailability ?? packQuery.data?.modeAvailability ?? null;

  const fallback = useMemo(() => {
    if (session?.unitId) return buildVocabularyUnitRoute(session.unitId);
    if (session?.packId) return buildVocabularyPackRoute(session.packId);
    if (launch?.kind === 'CREATE') {
      return launch.input.scope.type === 'UNIT'
        ? buildVocabularyUnitRoute(launch.input.scope.id)
        : buildVocabularyPackRoute(launch.input.scope.id);
    }
    return APP_ROUTES.tabs.vocabulary;
  }, [launch, session?.packId, session?.unitId]);

  const expired =
    session?.status === 'EXPIRED' ||
    (deadline != null && (deadline === expiredDeadline || deadline <= Date.now()));

  useEffect(() => {
    return () => {
      void engine.flushBeforeLeave();
    };
  }, [engine.flushBeforeLeave]);

  const practiced = usePracticeActivity(
    session?.status === 'OPEN' && !expired && !submitting && !switchingMode ? session.id : undefined,
  );
  const currentQuestion = session?.questions[index];
  const currentAnswer = currentQuestion ? answers[currentQuestion.id] ?? '' : '';
  const currentFeedback = currentQuestion ? checkedFeedbackById[currentQuestion.id] : undefined;
  const checkedFeedbackList = Object.values(checkedFeedbackById);
  const isLocked = currentQuestion
    ? Boolean(currentQuestion.checked || currentQuestion.gaveUp || lockedIds.has(currentQuestion.id))
    : false;
  const answeredCount = session
    ? session.questions.filter((q) => Boolean(answers[q.id]?.trim()) || q.checked || lockedIds.has(q.id)).length
    : 0;
  const unansweredCount = session ? session.questions.length - answeredCount : 0;

  const activeMode: PracticeMode =
    session?.mode ?? (launch?.kind === 'CREATE' ? launch.input.mode : 'MIXED');
  const activeScope = session
    ? session.unitId
      ? ({ type: 'UNIT', id: session.unitId } as const)
      : ({ type: 'PACK', id: session.packId } as const)
    : launch?.kind === 'CREATE'
      ? launch.input.scope
      : null;

  const executeInPlaceModeSwitch = async (mode: PracticeMode, limit: number) => {
    if (switchingMode) return;
    setSwitchModeError(null);
    setSwitchingMode(true);
    try {
      const updated = await engine.switchMode(mode, limit);
      if (!updated) return;
      if (mode === 'GUESS_WORD') {
        router.replace(
          buildVocabularyGuessRoute({
            kind: 'RESUME',
            sessionId: updated.id,
            ...(updated.unitId ? { unitId: updated.unitId } : {}),
            ...(launch?.curriculumContext ? { curriculumContext: launch.curriculumContext } : {}),
          }),
        );
        return;
      }
      setIndex(0);
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    } catch (failure) {
      setSwitchModeError(failure);
    } finally {
      setSwitchingMode(false);
    }
  };

  const navigateMode = async (mode: PracticeMode, entryIds?: string[], autoStart = true) => {
    if (!activeScope) return;
    if (session && session.status === 'OPEN' && !expired && !entryIds?.length && autoStart) {
      if (mode === activeMode) return;
      const maxAvail = availability?.[mode] ?? session.questions.length;
      const limit = Math.max(1, launch?.curriculumContext?.config?.entryIds?.length ?? 0,
        Math.min(20, maxAvail || session.questions.length));
      await executeInPlaceModeSwitch(mode, limit);
      return;
    }
    await engine.flushBeforeLeave();
    const maxAvail = availability?.[mode] ?? 20;
    const limit = entryIds?.length
      ? entryIds.length
      : Math.max(1, Math.min(20, maxAvail || 20));
    router.replace(
      buildVocabularyModeRoute({
        scope: activeScope,
        mode,
        limit,
        ...(entryIds ? { entryIds } : {}),
        autoStart,
        ...(launch?.curriculumContext ? { curriculumContext: launch.curriculumContext } : {}),
      }),
    );
  };

  const navigateFlashcards = async () => {
    if (!activeScope) return;
    await engine.flushBeforeLeave();
    router.replace(
      buildVocabularyFlashcardRoute({
        ...(activeScope.type === 'UNIT' ? { unitId: activeScope.id } : { packId: activeScope.id }),
        scope: 'DUE_AND_NEW',
        limit: 30,
        autoStart: true,
      }),
    );
  };

  const returnToContent = () => {
    if (launch?.curriculumContext && !router.canGoBack()) {
      router.replace(buildCurriculumPathRoute(launch.curriculumContext.pathId));
    } else router.dismissTo(fallback);
  };

  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(launch?.curriculumContext ? buildCurriculumPathRoute(launch.curriculumContext.pathId) : fallback);
  };

  const goQuestion = (nextIndex: number) => {
    if (!session || nextIndex < 0 || nextIndex >= session.questions.length) return;
    Keyboard.dismiss();
    setIndex(nextIndex);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const handleSubmitPress = () => {
    Keyboard.dismiss();
    if (unansweredCount > 0) {
      setConfirm('SUBMIT');
    } else {
      void engine.submit();
    }
  };

  if (!launch) {
    return (
      <Screen scroll={false} contentWidth="reading">
        <StudySessionHeader backLabel={t('lexicon.back')} title={t('vocabularyPractice.title')} onBack={handleBack} />
        <StudyFailure invalid error={null} onRetry={() => undefined} />
      </Screen>
    );
  }

  const saveLabelKey =
    saveState !== 'idle' ? (`vocabularyPractice.saveStatus.${saveState}` as const) : null;

  return (
    <Screen scroll={false} edges={['top']} contentWidth="reading" contentClassName="gap-2">
      <StudySessionHeader
        backLabel={t('lexicon.back')}
        title={session?.unitTitle ?? t(`vocabularyStudy.modes.${activeMode}`)}
        onBack={handleBack}
        rightAction={
          <View className="flex-row items-center gap-1">
            {activeScope ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('vocabularyHub.switchModeTitle')}
                accessibilityState={{ disabled: switchingMode || submitting || Boolean(checkingId) }}
                disabled={switchingMode || submitting || Boolean(checkingId)}
                onPress={() => setModeSheetOpen(true)}
                className="min-h-12 flex-row items-center gap-1 rounded-pill border border-border bg-surface px-2.5 py-1 active:opacity-80 disabled:opacity-50"
              >
                <Text variant="caption" className="font-semibold text-primary">
                  {t(`vocabularyStudy.modes.${activeMode}`)}
                </Text>
                <Icon icon={ChevronDown} size="inline" tone="primary" />
              </Pressable>
            ) : null}
            {session?.status === 'OPEN' && !expired && activeScope ? (
              <IconButton
                accessibilityLabel={t('vocabularyHub.customizeSession')}
                disabled={switchingMode}
                icon={<Icon icon={SlidersHorizontal} size="inline" tone="muted" />}
                onPress={() => {
                  if (launch.kind === 'CREATE') engine.resetToSetup();
                  else void navigateMode(activeMode, undefined, false);
                }}
              />
            ) : null}
          </View>
        }
      />

      {status === 'loading' ? (
        <StudyLoading variant="card" />
      ) : status === 'error' ? (
        <StudyFailure error={loadError} onRetry={() => void engine.reload()} />
      ) : status === 'setup' && (launch.kind === 'CREATE' || activeScope) ? (
        <KeyboardAwareScrollView
          ref={scrollRef}
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          <PracticeSetup
            input={
              launch.kind === 'CREATE'
                ? launch.input
                : {
                    scope: activeScope!,
                    mode: activeMode === 'GUESS_WORD' ? 'MIXED' : activeMode,
                    limit: 10,
                  }
            }
            disabled={false}
            onStart={(finalInput) => {
              Keyboard.dismiss();
              void engine.startSession(finalInput);
            }}
          />
        </KeyboardAwareScrollView>
      ) : expired && session?.status !== 'SUBMITTED' ? (
        <View className="flex-1 justify-center gap-4">
          <AlertBanner
            tone="warning"
            title={t('vocabularyPractice.expiredTitle')}
            message={t('vocabularyPractice.expiredBody')}
          />
          <Button
            onPress={() => {
              if (activeScope) void navigateMode(activeMode);
              else engine.resetToSetup();
            }}
          >
            {t('vocabularyPractice.newSession')}
          </Button>
          <Button variant="outline" onPress={returnToContent}>
            {t('vocabularyPractice.backToContent')}
          </Button>
        </View>
      ) : session?.status === 'SUBMITTED' ? (
        <KeyboardAwareScrollView
          ref={scrollRef}
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        >
          <PracticeSummary
            session={session}
            curriculumContext={launch.curriculumContext}
            onRetryWrong={(wrongIds) => void navigateMode(activeMode, wrongIds, true)}
            onSwitchMode={() => setModeSheetOpen(true)}
            onNewSession={() => {
              if (launch.kind === 'CREATE') engine.resetToSetup();
              else if (activeScope) void navigateMode(activeMode, undefined, false);
            }}
            onBack={returnToContent}
          />
        </KeyboardAwareScrollView>
      ) : session && currentQuestion ? (
        <>
          {launch.curriculumContext ? <CurriculumStudyBanner context={launch.curriculumContext} /> : null}
          <View className="gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1">
                <StudyProgress
                  current={index + 1}
                  total={session.questions.length}
                  label={t('vocabularyPractice.questionProgress', {
                    current: index + 1,
                    total: session.questions.length,
                  })}
                />
              </View>
              <View className="shrink-0 flex-row items-center gap-2">
                {checkedFeedbackList.length > 0 ? (
                  <View className="flex-row items-center gap-2">
                    <View className="flex-row items-center gap-0.5">
                      <Icon icon={Check} size="inline" tone="success" accessible={false} />
                      <Text variant="caption" numeric className="font-semibold text-success">
                        {checkedFeedbackList.filter((f) => f.correct).length}
                      </Text>
                    </View>
                    <View className="flex-row items-center gap-0.5">
                      <Icon icon={X} size="inline" tone="destructive" accessible={false} />
                      <Text variant="caption" numeric className="font-semibold text-destructive">
                        {checkedFeedbackList.filter((f) => !f.correct).length}
                      </Text>
                    </View>
                  </View>
                ) : null}
                <IconButton
                  size="sm"
                  accessibilityLabel={t(autoPlayAudio ? 'vocabularyFlashcards.autoPlayOn' : 'vocabularyFlashcards.autoPlayOff')}
                  icon={<Icon icon={autoPlayAudio ? Volume2 : VolumeX} size="inline" tone={autoPlayAudio ? 'primary' : 'muted'} />}
                  onPress={() => setAutoPlayAudio((v) => !v)}
                />
              </View>
            </View>
            {saveLabelKey ? (
              <Text variant="caption" accessibilityLiveRegion="polite" className={
                saveState === 'error' ? 'text-destructive'
                  : saveState === 'offline' || saveState === 'rateLimited' ? 'text-warning'
                    : 'text-muted-foreground'
              }>
                {t(saveLabelKey)}
              </Text>
            ) : null}
          </View>

          {saveError instanceof ApiError && saveError.code === 'STATE_CONFLICT' ? (
            <AlertBanner tone="warning" message={t('vocabularyPractice.errors.stateConflict')} />
          ) : null}
          {checkError ? <AlertBanner tone="error" message={t(studyErrorKey(checkError))} /> : null}
          {switchModeError ? <AlertBanner tone="error" message={t(studyErrorKey(switchModeError))} /> : null}
          {submitError ? <AlertBanner tone="error" message={t(studyErrorKey(submitError))} /> : null}

          <KeyboardAwareScrollView
            ref={scrollRef}
            bottomOffset={fontScale >= 1.5 ? 180 : 110}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 12, paddingBottom: 24 }}
            className="flex-1"
          >
            <PracticeQuestionCard
              question={currentQuestion}
              showMode={activeMode === 'MIXED'}
              autoPlayAudio={autoPlayAudio}
              answer={currentAnswer}
              feedback={currentFeedback}
              disabled={submitting || checkingId === currentQuestion.id}
              onChangeAnswer={(val) => { practiced(); engine.setQuestionAnswer(currentQuestion.id, val); }}
              onSelectOption={(key) => {
                if (isLocked) return;
                practiced();
                Keyboard.dismiss();
                void engine.checkQuestion(currentQuestion.id, key);
              }}
              onSubmitEditing={() => {
                if (!isLocked && currentAnswer.trim()) {
                  practiced();
                  void engine.checkQuestion(currentQuestion.id);
                }
              }}
            />

            {!isLocked ? (
              <View className="flex-row gap-2 pt-1">
                {!currentQuestion.options?.length ? (
                  <Button
                    className="flex-1"
                    loading={checkingId === currentQuestion.id}
                    disabled={submitting || !currentAnswer.trim()}
                    onPress={() => {
                      Keyboard.dismiss();
                      practiced();
                      void engine.checkQuestion(currentQuestion.id);
                    }}
                  >
                    {t('vocabularyPractice.checkNow')}
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  className={currentQuestion.options?.length ? 'flex-1' : undefined}
                  accessibilityLabel={t('vocabularyPractice.giveUp')}
                  leftIcon={<Icon icon={Eye} size="inline" tone="muted" />}
                  disabled={submitting || checkingId === currentQuestion.id}
                  onPress={() => {
                    Keyboard.dismiss();
                    void engine.giveUpQuestion(currentQuestion.id);
                  }}
                >
                  {t('vocabularyPractice.revealAnswerShort')}
                </Button>
              </View>
            ) : null}
          </KeyboardAwareScrollView>

          <ActionFooter>
            <View className="flex-row items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="min-h-12"
                disabled={index === 0 || submitting}
                leftIcon={<Icon icon={ChevronLeft} size="inline" />}
                onPress={() => goQuestion(index - 1)}
              >
                {t('vocabularyPractice.previous')}
              </Button>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('vocabularyPractice.openGrid')}
                onPress={() => setGridOpen(true)}
                className="min-h-12 flex-1 flex-row items-center justify-center gap-1.5 px-2 active:opacity-80"
              >
                <Icon icon={LayoutGrid} size="inline" tone="muted" />
                <Text variant="caption" numeric className="font-semibold">
                  {index + 1} / {session.questions.length}
                </Text>
              </Pressable>
              {index + 1 < session.questions.length ? (
                <Button
                  size="sm"
                  className="min-h-12"
                  disabled={submitting}
                  rightIcon={<Icon icon={ChevronRight} size="inline" tone="primaryForeground" />}
                  onPress={() => goQuestion(index + 1)}
                >
                  {t('vocabularyPractice.next')}
                </Button>
              ) : (
                <Button
                  size="sm"
                  className="min-h-12"
                  loading={submitting}
                  onPress={handleSubmitPress}
                >
                  {t('vocabularyPractice.submit')}
                </Button>
              )}
            </View>
          </ActionFooter>
        </>
      ) : null}

      {/* Question Navigator Grid Sheet */}
      {session ? (
        <Sheet
          open={gridOpen}
          onClose={() => setGridOpen(false)}
          title={t('vocabularyPractice.questionList')}
          closeLabel={t('savedVocabulary.cancel')}
        >
          <View className="gap-4 pb-4">
            <QuestionGrid
              title={t('vocabularyPractice.questionProgress', {
                current: index + 1,
                total: session.questions.length,
              })}
              currentId={currentQuestion?.id ?? ''}
              questions={session.questions.map((item, qIdx) => {
                const fb = checkedFeedbackById[item.id];
                const hasDraft = Boolean(answers[item.id]?.trim());
                return {
                  id: item.id,
                  number: String(qIdx + 1),
                  accessibilityLabel: t('vocabularyPractice.questionProgress', {
                    current: qIdx + 1,
                    total: session.questions.length,
                  }),
                  answered: hasDraft || Boolean(item.checked),
                  status: fb ? (fb.correct ? 'correct' : 'wrong') : undefined,
                };
              })}
              onQuestionPress={(qid) => {
                const targetIdx = session.questions.findIndex((item) => item.id === qid);
                setGridOpen(false);
                if (targetIdx >= 0) goQuestion(targetIdx);
              }}
            />
            {session.status === 'OPEN' && !expired ? (
              <Button loading={submitting} onPress={() => { setGridOpen(false); handleSubmitPress(); }}>
                {t('vocabularyPractice.submit')}
              </Button>
            ) : null}
          </View>
        </Sheet>
      ) : null}

      {/* In-session Mode Switcher */}
      {activeScope && modeSheetOpen ? (
        <SwitchModeSheet
          open={modeSheetOpen}
          onClose={() => setModeSheetOpen(false)}
          currentMode={activeMode}
          availability={availability}
          onSelectFlashcards={() => void navigateFlashcards()}
          onSelectPracticeMode={(mode) => void navigateMode(mode, undefined, true)}
          onCustomize={() => {
            if (session) {
              void navigateMode(activeMode, undefined, false);
            } else {
              engine.resetToSetup();
            }
          }}
        />
      ) : null}

      <Dialog
        open={confirm === 'SUBMIT'}
        onClose={() => setConfirm(null)}
        title={t('vocabularyPractice.submitConfirmTitle')}
        footer={
          <View className="gap-2">
            <Button
              onPress={() => {
                setConfirm(null);
                void engine.submit();
              }}
            >
              {t('vocabularyPractice.submit')}
            </Button>
            <Button variant="outline" onPress={() => setConfirm(null)}>
              {t('vocabularyPractice.keepPracticing')}
            </Button>
          </View>
        }
      >
        <Text>
          {t('vocabularyPractice.submitConfirmBody', { count: unansweredCount })}
        </Text>
      </Dialog>
    </Screen>
  );
}
