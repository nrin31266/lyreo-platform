import { useRouter } from 'expo-router';
import { Check, Minus, Plus, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { ErrorState } from '@/components/states/error-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';
import { completeOnboarding, type LearnerProfileDto } from './api';
import {
  buildOnboardingPayload,
  DAILY_MINUTES_PRESETS,
  DEFAULT_DAILY_MINUTES,
  DEFAULT_TOEIC_SCORE,
  isValidToeicTargetScore,
  mapOnboardingFieldErrors,
  normalizeDailyMinutes,
  ONBOARDING_GOALS,
  ONBOARDING_LEVELS,
  stepToeicTargetScore,
  TOEIC_SCORE_PRESETS,
  type OnboardingFieldErrors,
  type OnboardingGoal,
  type OnboardingLevel,
} from './validation';

const TOTAL_STEPS = 3;

export function OnboardingScreen() {
  const client = useApiClient();
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const { t } = useTranslation('mobile');

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [goal, setGoal] = useState<OnboardingGoal>('CONVERSATION');
  const [toeicTargetScore, setToeicTargetScore] = useState<number>(DEFAULT_TOEIC_SCORE);
  const [toeicScoreText, setToeicScoreText] = useState<string>(String(DEFAULT_TOEIC_SCORE));
  const [currentLevel, setCurrentLevel] = useState<OnboardingLevel>('B1');
  const [dailyMinutes, setDailyMinutes] = useState<number>(DEFAULT_DAILY_MINUTES);
  const [minutesText, setMinutesText] = useState<string>(String(DEFAULT_DAILY_MINUTES));
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [completedProfile, setCompletedProfile] = useState<LearnerProfileDto | null>(null);

  const parsedToeic = Number(toeicScoreText.trim());
  const toeicValid = goal !== 'TOEIC' || (toeicScoreText.trim().length > 0 && isValidToeicTargetScore(parsedToeic));

  const parsedMinutes = Number(minutesText.trim());
  const minutesInputValid = minutesText.trim().length > 0 && Number.isFinite(parsedMinutes);

  function selectGoal(nextGoal: OnboardingGoal) {
    setGoal(nextGoal);
    setFieldErrors((prev) => ({ ...prev, goal: undefined, toeicTargetScore: undefined }));
  }

  function applyToeicScore(score: number) {
    setToeicTargetScore(score);
    setToeicScoreText(String(score));
    setFieldErrors((prev) => ({ ...prev, toeicTargetScore: undefined }));
  }

  function handleToeicTextChange(text: string) {
    const digitsOnly = text.replace(/[^0-9]/g, '');
    setToeicScoreText(digitsOnly);
    const parsed = Number(digitsOnly);
    if (digitsOnly.length > 0 && Number.isFinite(parsed)) {
      setToeicTargetScore(parsed);
    }
    setFieldErrors((prev) => ({ ...prev, toeicTargetScore: undefined }));
  }

  function applyMinutes(minutes: number) {
    const normalized = normalizeDailyMinutes(minutes);
    setDailyMinutes(normalized);
    setMinutesText(String(normalized));
    setFieldErrors((prev) => ({ ...prev, dailyMinutes: undefined }));
  }

  function handleMinutesTextChange(text: string) {
    const digitsOnly = text.replace(/[^0-9]/g, '');
    setMinutesText(digitsOnly);
    const parsed = Number(digitsOnly);
    if (digitsOnly.length > 0 && Number.isFinite(parsed)) {
      setDailyMinutes(parsed);
    }
    setFieldErrors((prev) => ({ ...prev, dailyMinutes: undefined }));
  }

  async function handleSubmit() {
    if (!minutesInputValid) return;
    setSubmitting(true);
    setSubmitError(null);
    setFieldErrors({});

    const payload = buildOnboardingPayload({
      goal,
      currentLevel,
      dailyMinutes: parsedMinutes,
      toeicTargetScore: goal === 'TOEIC' ? parsedToeic : null,
    });

    try {
      const saved = await completeOnboarding(client, payload);
      gate?.markOnboarded(saved);
      setCompletedProfile(saved);
    } catch (error) {
      const mapped = mapOnboardingFieldErrors(error);
      setFieldErrors(mapped);
      if (mapped.goal || mapped.toeicTargetScore) {
        setStep(1);
      } else if (mapped.currentLevel) {
        setStep(2);
      }
      if (error instanceof ApiError && error.detail) {
        setSubmitError(error.detail);
      } else {
        setSubmitError(t('onboarding.submitFailed'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (completedProfile) {
    const suggestion = completedProfile.starterSuggestion ?? {
      topic: goal === 'WORK' || goal === 'TOEIC' ? goal : 'CONVERSATION',
      difficulty: currentLevel === 'B1' || currentLevel === 'B2'
        ? 'INTERMEDIATE'
        : currentLevel === 'C1' || currentLevel === 'C2'
          ? 'ADVANCED'
          : 'BEGINNER',
      dailyMinutes: normalizeDailyMinutes(dailyMinutes),
    };

    return (
      <Screen contentClassName="flex-grow justify-center py-4">
        <Badge
          label={t('onboarding.resultEyebrow')}
          tone="primary"
          icon={<Icon icon={Sparkles} tone="primary" size={14} />}
        />
        <Text variant="display">{t('onboarding.resultTitle')}</Text>
        <Text className="text-muted-foreground">{t('onboarding.resultSubtitle')}</Text>

        <Card variant="elevated" className="gap-4">
          <View className="gap-1">
            <Text variant="caption">{t('onboarding.resultTopic')}</Text>
            <Text variant="title">{t(`onboarding.goals.${suggestion.topic}`)}</Text>
          </View>
          <View className="flex-row gap-4 border-t border-border pt-4">
            <View className="flex-1 gap-1">
              <Text variant="caption">{t('onboarding.resultDifficulty')}</Text>
              <Text variant="subtitle">{t(`onboarding.difficulties.${suggestion.difficulty}`)}</Text>
            </View>
            <View className="flex-1 gap-1">
              <Text variant="caption">{t('onboarding.resultDailyMinutes')}</Text>
              <Text variant="subtitle">
                {t('onboarding.dailyMinutesUnit', { minutes: suggestion.dailyMinutes })}
              </Text>
            </View>
          </View>
        </Card>

        <Button
          size="lg"
          onPress={() => router.replace(APP_ROUTES.tabs.home)}
        >
          {t('onboarding.startLearning')}
        </Button>
      </Screen>
    );
  }

  return (
    <Screen keyboardAware contentClassName="flex-grow justify-between py-2">
      <View className="gap-4">
        <View className="gap-2">
          <Text variant="eyebrow">{t('onboarding.stepLabel', { step, total: TOTAL_STEPS })}</Text>
          <ProgressBar
            value={(step / TOTAL_STEPS) * 100}
            accessibilityLabel={t('onboarding.stepLabel', { step, total: TOTAL_STEPS })}
          />
          <Text variant="display" className="mt-1">{t('onboarding.title')}</Text>
        </View>

        {submitError ? <ErrorState message={submitError} /> : null}

        {step === 1 ? (
          <View className="gap-3">
            <Text variant="title">{t('onboarding.step1Title')}</Text>
            <Text className="text-sm text-muted-foreground">{t('onboarding.step1Subtitle')}</Text>
            {fieldErrors.goal ? (
              <Text className="text-xs text-destructive">{fieldErrors.goal}</Text>
            ) : null}

            <View className="gap-2.5">
              {ONBOARDING_GOALS.map((option) => {
                const selected = goal === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => selectGoal(option)}
                    className={cn(
                      'flex-row items-center justify-between gap-3 rounded-lg border p-4 active:opacity-85',
                      selected ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                    )}
                  >
                    <View className="flex-1 gap-0.5">
                      <Text
                        className={cn(
                          'text-base font-bold',
                          selected ? 'text-primary-subtle-foreground' : 'text-foreground',
                        )}
                      >
                        {t(`onboarding.goals.${option}`)}
                      </Text>
                      <Text className="text-xs text-muted-foreground">
                        {t(`onboarding.goalDescriptions.${option}`)}
                      </Text>
                    </View>
                    {selected ? <Icon icon={Check} tone="primary" size={18} /> : null}
                  </Pressable>
                );
              })}
            </View>

            {goal === 'TOEIC' ? (
              <Card className="mt-2 gap-3">
                <View className="gap-0.5">
                  <Text variant="subtitle">{t('onboarding.toeicTargetTitle')}</Text>
                  <Text variant="caption">{t('onboarding.toeicTargetHint')}</Text>
                </View>

                <View className="flex-row flex-wrap gap-2">
                  {TOEIC_SCORE_PRESETS.map((preset) => (
                    <Chip
                      key={preset}
                      label={String(preset)}
                      selected={parsedToeic === preset}
                      onPress={() => applyToeicScore(preset)}
                    />
                  ))}
                </View>

                <View className="flex-row items-center gap-2">
                  <IconButton
                    accessibilityLabel={t('onboarding.decreaseScore')}
                    icon={<Icon icon={Minus} size={18} />}
                    onPress={() => applyToeicScore(stepToeicTargetScore(Number.isFinite(parsedToeic) ? parsedToeic : toeicTargetScore, -5))}
                  />
                  <View className="flex-1">
                    <Input
                      keyboardType="number-pad"
                      value={toeicScoreText}
                      onChangeText={handleToeicTextChange}
                      error={
                        fieldErrors.toeicTargetScore
                        ?? (!toeicValid ? t('onboarding.toeicInvalid') : undefined)
                      }
                      maxLength={3}
                    />
                  </View>
                  <IconButton
                    accessibilityLabel={t('onboarding.increaseScore')}
                    icon={<Icon icon={Plus} size={18} />}
                    onPress={() => applyToeicScore(stepToeicTargetScore(Number.isFinite(parsedToeic) ? parsedToeic : toeicTargetScore, 5))}
                  />
                </View>
              </Card>
            ) : null}
          </View>
        ) : null}

        {step === 2 ? (
          <View className="gap-3">
            <Text variant="title">{t('onboarding.step2Title')}</Text>
            <Text className="text-sm text-muted-foreground">{t('onboarding.step2Subtitle')}</Text>
            {fieldErrors.currentLevel ? (
              <Text className="text-xs text-destructive">{fieldErrors.currentLevel}</Text>
            ) : null}

            <View className="gap-2">
              {ONBOARDING_LEVELS.map((option) => {
                const selected = currentLevel === option;
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      setCurrentLevel(option);
                      setFieldErrors((prev) => ({ ...prev, currentLevel: undefined }));
                    }}
                    className={cn(
                      'min-h-12 flex-row items-center justify-between rounded-lg border px-4 py-3 active:opacity-85',
                      selected ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                    )}
                  >
                    <Text
                      className={cn(
                        'font-semibold',
                        selected ? 'text-primary-subtle-foreground' : 'text-foreground',
                      )}
                    >
                      {t(`onboarding.levels.${option}`)}
                    </Text>
                    {selected ? <Icon icon={Check} tone="primary" size={18} /> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        {step === 3 ? (
          <View className="gap-3">
            <Text variant="title">{t('onboarding.step3Title')}</Text>
            <Text className="text-sm text-muted-foreground">{t('onboarding.step3Subtitle')}</Text>

            <View className="flex-row flex-wrap gap-2">
              {DAILY_MINUTES_PRESETS.map((preset) => (
                <Chip
                  key={preset}
                  label={t('onboarding.dailyMinutesUnit', { minutes: preset })}
                  selected={minutesInputValid && normalizeDailyMinutes(parsedMinutes) === preset}
                  onPress={() => applyMinutes(preset)}
                />
              ))}
            </View>

            <Input
              label={t('onboarding.dailyMinutesCustom')}
              helperText={t('onboarding.dailyMinutesHint')}
              keyboardType="number-pad"
              value={minutesText}
              onChangeText={handleMinutesTextChange}
              error={
                fieldErrors.dailyMinutes
                ?? (!minutesInputValid ? t('onboarding.dailyMinutesInvalid') : undefined)
              }
              maxLength={3}
            />
          </View>
        ) : null}
      </View>

      <View className="mt-6 flex-row gap-3">
        {step > 1 ? (
          <Button
            className="flex-1"
            variant="outline"
            size="lg"
            disabled={submitting}
            onPress={() => setStep((current) => (current === 3 ? 2 : 1))}
          >
            {t('onboarding.back')}
          </Button>
        ) : null}

        {step < 3 ? (
          <Button
            className="flex-1"
            size="lg"
            disabled={step === 1 && !toeicValid}
            onPress={() => setStep((current) => (current === 1 ? 2 : 3))}
          >
            {t('onboarding.next')}
          </Button>
        ) : (
          <Button
            className="flex-1"
            size="lg"
            loading={submitting}
            disabled={!minutesInputValid}
            onPress={() => void handleSubmit()}
          >
            {t('onboarding.finish')}
          </Button>
        )}
      </View>
    </Screen>
  );
}
