import { Redirect, useFocusEffect, useRouter } from 'expo-router';
import { ArrowLeft, ArrowRight, CheckCircle2, Clock3, Minus, Plus, Target } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Keyboard, useWindowDimensions, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { ChoiceRow } from '@/components/study/choice-row';
import { DifficultyBadge } from '@/components/study/study-badges';
import { StudyProgress } from '@/components/study/study-progress';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { APP_ROUTES } from '@/navigation/routes';
import { completeOnboarding, type LearnerProfileDto } from './api';
import {
  buildOnboardingPayload,
  DAILY_MINUTES_PRESETS,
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
  TOEIC_SCORE_PRESETS,
  type OnboardingFieldErrors,
  type OnboardingGoal,
  type OnboardingLevel,
} from './validation';

type Step = 1 | 2 | 3;

function Preset({ label, selected, disabled, onPress }: {
  label: string; selected: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Button
      accessibilityState={{ selected }}
      variant={selected ? 'soft' : 'outline'}
      disabled={disabled}
      onPress={onPress}
      className={selected ? 'min-w-16 grow border border-primary px-3' : 'min-w-16 grow px-3'}
    >
      {label}
    </Button>
  );
}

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
        <Icon icon={CheckCircle2} tone="success" size={36} />
        <Text variant="h1" accessibilityRole="header" accessibilityLiveRegion="polite">
          {t('onboarding.resultTitle')}
        </Text>
        {differs ? <AlertBanner tone="info" message={t('onboarding.savedPlanDiffers')} />
          : <Text className="text-sm text-muted-foreground">{t('onboarding.resultSubtitle')}</Text>}
      </View>
      <Card className="gap-3">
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
      </Card>
      <Button onPress={start} rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" size="inline" />}>
        {t('onboarding.startLearning')}
      </Button>
    </Screen>
  );
}

export function OnboardingScreen() {
  const client = useApiClient();
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const { t } = useTranslation('mobile');
  const { width, fontScale } = useWindowDimensions();
  const stackActions = width < 360 || fontScale >= 1.3;

  const [step, setStep] = useState<Step>(1);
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
    if (step === 1) return false;
    Keyboard.dismiss();
    setSubmitError(null);
    setStep(step === 3 ? 2 : 1);
    return true;
  }, [completed, start, step]);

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
      setStep(step === 1 ? 2 : 3);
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
      // Core returns the first saved profile on retries. A null score preserves an existing target.
      const differs = saved.goal !== payload.goal || saved.currentLevel !== payload.currentLevel
        || saved.dailyMinutes !== payload.dailyMinutes
        || (payload.toeicTargetScore !== null && saved.toeicTargetScore !== payload.toeicTargetScore);
      setCompleted({ profile: saved, differs });
      gate?.markOnboarded(saved);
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
  if (gate?.onboarded) return <Redirect href={APP_ROUTES.tabs.home} />;

  const progressLabel = t('onboarding.stepLabel', { step, total: 3 });
  const heading = t(`onboarding.step${step}Title`);
  const scoreError = fieldErrors.toeicTargetScore ?? (!validScore ? t('onboarding.toeicInvalid') : undefined);
  const minutesError = fieldErrors.dailyMinutes ?? (!validMinutes ? t('onboarding.dailyMinutesInvalid') : undefined);

  return (
    <Screen key={step} keyboardAware contentWidth="form" contentClassName="flex-grow justify-between gap-5 py-2">
      <View className="gap-4">
        <StudyProgress current={step} total={3} label={progressLabel} compactLabel={progressLabel} />
        <View className="gap-1">
          <Text variant="h1" accessibilityRole="header" accessibilityLiveRegion="polite">{heading}</Text>
          <Text className="text-sm text-muted-foreground">{t(`onboarding.step${step}Subtitle`)}</Text>
        </View>

        {step === 1 ? (
          <>
            {fieldErrors.goal ? <AlertBanner tone="error" message={fieldErrors.goal} /> : null}
            <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={heading}>
              {ONBOARDING_GOALS.map(option => (
                <ChoiceRow
                  key={option}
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
              <View className="gap-2 border-t border-border pt-3">
                <View className="flex-row items-center gap-2">
                  <Icon icon={Target} tone="primary" size="inline" />
                  <Text className="shrink font-semibold">{t('onboarding.toeicTargetTitle')}</Text>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {TOEIC_SCORE_PRESETS.map(preset => (
                    <Preset key={preset} label={String(preset)} selected={score === preset}
                      onPress={() => { Keyboard.dismiss(); changeScore(String(preset)); }} />
                  ))}
                </View>
                <View className="flex-row items-center gap-2">
                  <IconButton variant="outline" className="rounded-md"
                    accessibilityLabel={t('onboarding.decreaseScore')} disabled={score === MIN_TOEIC_SCORE}
                    icon={<Icon icon={Minus} />} onPress={() => changeScore(String(stepToeicTargetScore(score, -5)))} />
                  <View className="flex-1">
                    <Input accessibilityLabel={t('onboarding.toeicTargetTitle')} keyboardType="number-pad"
                      className="text-center font-semibold" value={scoreText} returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss} onChangeText={changeScore}
                      accessibilityHint={scoreError ?? t('onboarding.toeicTargetHint')} />
                  </View>
                  <IconButton variant="outline" className="rounded-md"
                    accessibilityLabel={t('onboarding.increaseScore')} disabled={score === MAX_TOEIC_SCORE}
                    icon={<Icon icon={Plus} />} onPress={() => changeScore(String(stepToeicTargetScore(score, 5)))} />
                </View>
                {scoreError ? <Text variant="caption" accessibilityRole="alert" className="text-destructive">{scoreError}</Text>
                  : <Text variant="caption">{t('onboarding.toeicTargetHint')}</Text>}
              </View>
            ) : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            {fieldErrors.currentLevel ? <AlertBanner tone="error" message={fieldErrors.currentLevel} /> : null}
            <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={heading}>
              {ONBOARDING_LEVELS.map(option => (
                <ChoiceRow
                  key={option} density="compact" className="min-h-12 rounded-md px-3 py-2"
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
            <View className="flex-row flex-wrap gap-2">
              {DAILY_MINUTES_PRESETS.map(preset => (
                <Preset key={preset} label={t('onboarding.minuteOption', { minutes: preset })}
                  selected={minutes === preset} disabled={submitting}
                  onPress={() => { Keyboard.dismiss(); changeMinutes(String(preset)); }} />
              ))}
            </View>
            <Input
              label={t('onboarding.dailyMinutesCustom')}
              helperText={t('onboarding.dailyMinutesHint')}
              keyboardType="number-pad" returnKeyType="done" onSubmitEditing={Keyboard.dismiss}
              value={minutesText} onChangeText={changeMinutes} editable={!submitting}
              error={minutesError} leftIcon={<Icon icon={Clock3} tone="muted" size="inline" />}
            />
            <Card padding="sm" className="gap-1">
              <Text variant="caption">{t('onboarding.review')}</Text>
              <Text className="font-semibold">
                {goal === 'TOEIC' ? t('onboarding.targetSummary', { score }) : t(`onboarding.goals.${goal}`)}
              </Text>
              <Text className="text-sm text-muted-foreground">{t(`onboarding.levels.${currentLevel}`)}</Text>
            </Card>
            {submitError ? <AlertBanner tone="error" message={submitError} /> : null}
          </>
        ) : null}
      </View>

      <View className={stackActions ? 'flex-col-reverse gap-2' : 'flex-row items-center gap-2'}>
        {step > 1 ? (
          <Button variant="ghost" disabled={submitting} onPress={goBack}
            leftIcon={<Icon icon={ArrowLeft} size="inline" />}>{t('onboarding.back')}</Button>
        ) : null}
        <Button className={stackActions ? 'w-full' : 'flex-1'} loading={submitting} disabled={!canAdvance}
          onPress={() => void advance()}
          rightIcon={submitting ? undefined : <Icon icon={ArrowRight} size="inline" tone="primaryForeground" />}>
          {submitting ? t('onboarding.saving') : step === 3 ? t('onboarding.finish') : t('onboarding.next')}
        </Button>
      </View>
    </Screen>
  );
}
