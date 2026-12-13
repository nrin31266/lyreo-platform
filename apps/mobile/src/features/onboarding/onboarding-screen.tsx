import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, ArrowRight, Clock3, Minus, Plus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, useWindowDimensions, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { DifficultyBadge } from '@/components/study/study-badges';
import { ProgressBar } from '@/components/ui/progress-bar';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { APP_ROUTES } from '@/navigation/routes';
import { layout } from '@/theme';
import { PlanChoice, PlanTarget, ReviewRow, WeeklyPlan } from './plan-controls';
import { completeOnboarding, type LearnerProfileDto } from './api';
import {
  buildOnboardingPayload,
  DEFAULT_DAILY_MINUTES,
  DEFAULT_TOEIC_SCORE,
  isValidDailyMinutes,
  isValidToeicTargetScore,
  mapOnboardingFieldErrors,
  MAX_TOEIC_SCORE,
  MIN_TOEIC_SCORE,
  ONBOARDING_GOALS,
  ONBOARDING_LEVELS,
  parseOnboardingNumber,
  stepToeicTargetScore,
  type OnboardingFieldErrors,
  type OnboardingGoal,
  type OnboardingLevel,
} from './validation';

type Step = 1 | 2 | 3;

type SavedPlan = { profile: LearnerProfileDto; differs: boolean };

function StarterPlan({ profile, differs, start }: SavedPlan & { start: () => void }) {
  const { t } = useTranslation('mobile');
  const suggestion = profile.starterSuggestion ?? {
    topic: profile.goal === 'WORK' || profile.goal === 'TOEIC' ? profile.goal : 'CONVERSATION',
    difficulty: profile.currentLevel === 'B1' || profile.currentLevel === 'B2'
      ? 'INTERMEDIATE' : profile.currentLevel === 'C1' || profile.currentLevel === 'C2' ? 'ADVANCED' : 'BEGINNER',
    dailyMinutes: profile.dailyMinutes,
  };
  return (
    <Screen contentWidth="form" contentClassName="flex-grow justify-center py-4">
      <View className="gap-2">
        <View className="flex-row items-center gap-3">
          <Text className="min-w-0 flex-1" variant="h1" accessibilityRole="header" accessibilityLiveRegion="polite">
            {t('onboarding.resultTitle')}
          </Text>
          <Mascot mood="celebrate" size="lg" />
        </View>
        {differs ? <AlertBanner tone="info" message={t('onboarding.savedPlanDiffers')} />
          : <Text className="text-sm text-muted-foreground">{t('onboarding.resultSubtitle')}</Text>}
      </View>
      <View className="gap-3 border-y border-border py-4">
        <View className="gap-1">
          <Text variant="caption">{t('onboarding.resultTopic')}</Text>
          <Text variant="h2">{t(`onboarding.goals.${suggestion.topic}`)}</Text>
          {profile.goal === 'TOEIC' && profile.toeicTargetScore ? (
            <Text numeric className="font-semibold text-primary">
              {t('onboarding.targetSummary', { score: profile.toeicTargetScore })}
            </Text>
          ) : null}
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <Text className="shrink text-sm">{t('onboarding.resultDifficulty')}</Text>
          <DifficultyBadge difficulty={suggestion.difficulty} />
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <Text className="shrink text-sm">{t('onboarding.resultDailyMinutes')}</Text>
          <Text numeric className="font-semibold">{t('onboarding.dailyMinutesUnit', { minutes: suggestion.dailyMinutes })}</Text>
        </View>
      </View>
      <Button onPress={start} rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" size="inline" />}>
        {t('onboarding.startLearning')}
      </Button>
    </Screen>
  );
}

export function OnboardingScreen() {
  const gate = useOptionalLearnerGate();
  // AppGateStack owns the loading and error states. A different learner must
  // never inherit a draft, pending request or result from the previous one.
  if (gate?.status !== 'ready') return null;
  return <OnboardingSteps key={gate.me.id} learnerId={gate.me.id}
    onboarded={gate.onboarded} markOnboarded={gate.markOnboarded} />;
}

function OnboardingSteps({ learnerId, onboarded, markOnboarded }: {
  learnerId: string;
  onboarded: boolean;
  markOnboarded: (profile: LearnerProfileDto) => void;
}) {
  const client = useApiClient();
  const router = useRouter();
  const { t } = useTranslation('mobile');
  const { fontScale } = useWindowDimensions();

  const [step, setStep] = useState<Step>(1);
  const [previousGoal, setPreviousGoal] = useState<{ goal: OnboardingGoal; scoreText: string } | null>(null);
  const [goal, setGoal] = useState<OnboardingGoal | null>(null);
  const [currentLevel, setCurrentLevel] = useState<OnboardingLevel | null>(null);
  const [scoreText, setScoreText] = useState(String(DEFAULT_TOEIC_SCORE));
  const [minutesText, setMinutesText] = useState(String(DEFAULT_DAILY_MINUTES));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [completed, setCompleted] = useState<SavedPlan | null>(null);
  const request = useRef<AbortController | null>(null);

  const score = parseOnboardingNumber(scoreText);
  const minutes = parseOnboardingNumber(minutesText);
  const validScore = goal !== 'TOEIC' || isValidToeicTargetScore(score);
  const validMinutes = isValidDailyMinutes(minutes);
  const canAdvance = step === 1 ? Boolean(goal && validScore && !fieldErrors.goal && !fieldErrors.toeicTargetScore)
    : step === 2 ? Boolean(currentLevel && !fieldErrors.currentLevel)
    : validMinutes && !fieldErrors.dailyMinutes;

  useEffect(() => () => request.current?.abort(), []);

  const start = useCallback(() => router.replace(APP_ROUTES.tabs.home), [router]);
  const goBack = useCallback(() => {
    if (request.current) return true;
    if (completed) {
      start();
      return true;
    }
    if (previousGoal) {
      Keyboard.dismiss();
      setGoal(previousGoal.goal);
      setScoreText(previousGoal.scoreText);
      setPreviousGoal(null);
      setStep(3);
      return true;
    }
    if (step === 1) return false;
    Keyboard.dismiss();
    setSubmitError(null);
    setStep(step === 3 ? 2 : 1);
    return true;
  }, [completed, previousGoal, start, step]);

  useFocusEffect(useCallback(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => subscription.remove();
  }, [goBack]));

  function changeScore(value: string) {
    setScoreText(value);
    setFieldErrors(previous => ({ ...previous, toeicTargetScore: undefined }));
  }

  function changeMinutes(value: string) {
    setMinutesText(value);
    setSubmitError(null);
    setFieldErrors(previous => ({ ...previous, dailyMinutes: undefined }));
  }

  async function advance() {
    if (request.current || !canAdvance || !goal || !validScore) return;
    Keyboard.dismiss();
    if (step !== 3) {
      // Repeated taps in the same frame must not skip a question.
      setStep(step === 1 && !previousGoal ? 2 : 3);
      setPreviousGoal(null);
      return;
    }
    if (!currentLevel || !validMinutes) return;
    const controller = new AbortController();
    request.current = controller;
    setSubmitting(true);
    setSubmitError(null);
    const payload = buildOnboardingPayload({
      goal, currentLevel, dailyMinutes: minutes, toeicTargetScore: score,
    });
    try {
      const saved = await completeOnboarding(client, payload, controller.signal);
      if (controller.signal.aborted) return;
      if (saved.learnerId !== learnerId) {
        setSubmitError(t('onboarding.submitFailed'));
        return;
      }
      // Core returns the first saved profile on retries. A null score preserves an existing target.
      const differs = saved.goal !== payload.goal || saved.currentLevel !== payload.currentLevel
        || saved.dailyMinutes !== payload.dailyMinutes
        || (payload.toeicTargetScore !== null && saved.toeicTargetScore !== payload.toeicTargetScore);
      setCompleted({ profile: saved, differs });
      markOnboarded(saved);
    } catch (error) {
      if (controller.signal.aborted) return;
      const mapped = mapOnboardingFieldErrors(error);
      const fields: OnboardingFieldErrors = {};
      // Use local, actionable copy rather than echoing backend diagnostics.
      if (mapped.goal || (goal !== 'TOEIC' && mapped.toeicTargetScore)) fields.goal = t('onboarding.goalError');
      if (mapped.toeicTargetScore && goal === 'TOEIC') fields.toeicTargetScore = t('onboarding.toeicInvalid');
      if (mapped.currentLevel) fields.currentLevel = t('onboarding.levelError');
      if (mapped.dailyMinutes) fields.dailyMinutes = t('onboarding.dailyMinutesInvalid');
      setFieldErrors(fields);
      if (fields.goal || fields.toeicTargetScore) setStep(1);
      else if (fields.currentLevel) setStep(2);
      else if (!fields.dailyMinutes) {
        setSubmitError(error instanceof ApiError && error.kind === 'network' ? t('api.networkError')
          : error instanceof ApiError && error.kind === 'timeout' ? t('api.timeoutError')
          : error instanceof ApiError && error.kind === 'rateLimited' ? t('api.rateLimited')
          : t('onboarding.submitFailed'));
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSubmitting(false);
    }
  }

  if (completed) return <StarterPlan {...completed} start={start} />;
  if (onboarded) return <Redirect href={APP_ROUTES.tabs.home} />;

  const progressLabel = t('onboarding.stepLabel', { step, total: 3 });
  const heading = t(`onboarding.step${step}Title`);
  const scoreError = fieldErrors.toeicTargetScore ?? (!validScore ? t('onboarding.toeicInvalid') : undefined);
  const minutesError = fieldErrors.dailyMinutes ?? (!validMinutes ? t('onboarding.dailyMinutesInvalid') : undefined);

  return (
    <Screen key={step} keyboardAware contentWidth="form" contentClassName="flex-grow justify-between gap-5 pb-3">
      <View className="gap-3">
        <View>
          <View className="min-h-12 flex-row flex-wrap content-center items-center gap-x-3">
            {step > 1 || previousGoal ? (
              <Button variant="ghost" className="px-0" disabled={submitting} onPress={goBack}
                leftIcon={<Icon icon={ArrowLeft} size="inline" />}>{t('onboarding.back')}</Button>
            ) : null}
            <Text variant="caption" className="ml-auto font-medium" numeric accessible={false} importantForAccessibility="no">
              {progressLabel}
            </Text>
          </View>
          <ProgressBar value={step / 3 * 100} accessibilityLabel={progressLabel} className="h-1" />
        </View>
        <View className="gap-1">
          <Text variant="h1" accessibilityRole="header" accessibilityLiveRegion="polite">{heading}</Text>
          <Text className="text-sm text-muted-foreground">{t(`onboarding.step${step}Subtitle`)}</Text>
        </View>

        {step === 1 ? (
          <>
            {fieldErrors.goal ? <AlertBanner tone="error" message={fieldErrors.goal} /> : null}
            <View className="overflow-hidden rounded-md border border-border bg-surface" accessibilityRole="radiogroup" accessibilityLabel={heading}>
              {ONBOARDING_GOALS.map((option, index) => (
                <PlanChoice
                  key={option} goal={option} first={index === 0}
                  label={t(`onboarding.goals.${option}`)}
                  description={t(`onboarding.goalDescriptions.${option}`)}
                  selected={goal === option}
                  onPress={() => {
                    Keyboard.dismiss();
                    setGoal(option);
                    setFieldErrors(previous => ({ ...previous, goal: undefined, toeicTargetScore: undefined }));
                  }}
                />
              ))}
            </View>
            {goal === 'TOEIC' ? (
              <PlanTarget kind="score" value={score} error={scoreError} onChange={changeScore}>
                {(focus, change) => (
                  <>
                    <View className="flex-row items-center gap-2">
                      <IconButton variant="outline" className="rounded-md"
                        accessibilityLabel={t('onboarding.decreaseScore')} disabled={score === MIN_TOEIC_SCORE}
                        icon={<Icon icon={Minus} />} onPress={() => change(String(stepToeicTargetScore(score, -5)))} />
                      <View className="flex-1">
                        <Input accessibilityLabel={t('onboarding.toeicTargetTitle')} keyboardType="number-pad"
                          autoFocus={focus} selectTextOnFocus
                          className="text-center font-semibold" value={scoreText} returnKeyType="done"
                          onSubmitEditing={Keyboard.dismiss} onChangeText={change}
                          accessibilityHint={scoreError ?? t('onboarding.toeicTargetHint')} />
                      </View>
                      <IconButton variant="outline" className="rounded-md"
                        accessibilityLabel={t('onboarding.increaseScore')} disabled={score === MAX_TOEIC_SCORE}
                        icon={<Icon icon={Plus} />} onPress={() => change(String(stepToeicTargetScore(score, 5)))} />
                    </View>
                    {scoreError ? <Text variant="caption" accessibilityRole="alert" className="text-destructive">{scoreError}</Text>
                      : <Text variant="caption">{t('onboarding.toeicTargetHint')}</Text>}
                  </>
                )}
              </PlanTarget>
            ) : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            {fieldErrors.currentLevel ? <AlertBanner tone="error" message={fieldErrors.currentLevel} /> : null}
            <View className="overflow-hidden rounded-md border border-border bg-surface" accessibilityRole="radiogroup" accessibilityLabel={heading}>
              {ONBOARDING_LEVELS.map((option, index) => (
                <PlanChoice
                  key={option} level={option} first={index === 0}
                  label={t(`onboarding.levels.${option}`)}
                  description={t(`onboarding.levelDescriptions.${option}`)}
                  selected={currentLevel === option}
                  onPress={() => {
                    setCurrentLevel(option);
                    setFieldErrors(previous => ({ ...previous, currentLevel: undefined }));
                  }}
                />
              ))}
            </View>
          </>
        ) : null}

        {step === 3 && goal && currentLevel ? (
          <>
            <PlanTarget kind="minutes" value={minutes} error={minutesError} disabled={submitting} onChange={changeMinutes}>
              {(focus, change) => (
                <Input
                  accessibilityLabel={t('onboarding.dailyMinutesCustom')} autoFocus={focus} selectTextOnFocus
                  helperText={t('onboarding.dailyMinutesHint')}
                  keyboardType="number-pad" returnKeyType="done" onSubmitEditing={Keyboard.dismiss}
                  value={minutesText} onChangeText={change} editable={!submitting}
                  error={minutesError} leftIcon={<Icon icon={Clock3} tone="muted" size="inline" />}
                />
              )}
            </PlanTarget>
            {validMinutes && !minutesError ? <WeeklyPlan dailyMinutes={minutes} /> : null}
            <View className="gap-1 pt-2">
              <Text variant="h3" className="pb-1">{t('onboarding.review')}</Text>
              <ReviewRow label={t('onboarding.editGoal')} disabled={submitting}
                answer={goal === 'TOEIC' ? t('onboarding.targetSummary', { score }) : t(`onboarding.goals.${goal}`)}
                onEdit={() => { Keyboard.dismiss(); setSubmitError(null); setPreviousGoal({ goal, scoreText }); setStep(1); }} />
              <ReviewRow label={t('onboarding.editLevel')} answer={t(`onboarding.levels.${currentLevel}`)}
                disabled={submitting} onEdit={() => { Keyboard.dismiss(); setSubmitError(null); setStep(2); }} />
            </View>
            {submitError ? <AlertBanner tone="error" message={submitError} /> : null}
          </>
        ) : null}
      </View>

      <Button fullWidth loading={submitting} disabled={!canAdvance} onPress={() => void advance()}
        rightIcon={submitting || fontScale >= layout.largeTextScale ? undefined
          : <Icon icon={ArrowRight} size="inline" tone="primaryForeground" />}>
        {submitting ? t('onboarding.saving') : step === 3 ? t('onboarding.finish') : t('onboarding.next')}
      </Button>
    </Screen>
  );
}
