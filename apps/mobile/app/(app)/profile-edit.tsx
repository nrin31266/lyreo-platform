import { onlineManager, useMutation } from '@tanstack/react-query';
import { useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQueryOnline } from '@/api/use-query-online';
import { ApiError } from '@/api/errors';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { RadioGroup } from '@/components/ui/radio-group';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useApiClient } from '@/api/api-provider';
import { updateLearnerProfile, type LearnerProfileEdit } from '@/features/account/api';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import type { LearnerProfileDto } from '@/features/onboarding/api';
import {
  isValidDailyMinutes, isValidToeicTargetScore, ONBOARDING_GOALS, ONBOARDING_LEVELS,
  parseOnboardingNumber, TOEIC_SCORE_PRESETS,
} from '@/features/onboarding/validation';
import { APP_ROUTES } from '@/navigation/routes';

const selectors = {
  goal: ONBOARDING_GOALS,
  currentLevel: ONBOARDING_LEVELS,
  focusArea: ['NONE', 'LISTENING', 'SPEAKING', 'VOCABULARY', 'GRAMMAR'],
} as const;

export default function ProfileEditScreen() {
  const { t } = useTranslation('mobile');
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const fallbackName = gate?.status === 'ready' ? gate.me.displayName : null;
  return <Screen contentWidth="form" keyboardAware>
    <BackButton label={t('tabs.profileTitle')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('profile.edit')} />
    {profile && gate ? (
      <ProfileForm key={profile.learnerId} profile={profile} fallbackName={fallbackName} onSaved={gate.markOnboarded} />
    ) : <ErrorState />}
  </Screen>;
}

function ProfileForm({
  profile: source,
  fallbackName,
  onSaved,
}: {
  profile: LearnerProfileDto;
  fallbackName?: string | null;
  onSaved: (profile: LearnerProfileDto) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const online = useQueryOnline();
  const router = useRouter();
  const navigation = useNavigation();
  // Compare edits with the originally displayed values, not a background profile refresh.
  const [profile] = useState(source);
  const initialDisplayName = profile.displayName?.trim() || fallbackName?.trim() || '';
  const [name, setName] = useState(initialDisplayName);
  const [minutes, setMinutes] = useState(String(profile.dailyMinutes));
  const [target, setTarget] = useState(profile.toeicTargetScore?.toString() ?? '');
  const [choices, setChoices] = useState({ goal: profile.goal, currentLevel: profile.currentLevel, focusArea: profile.focusArea ?? 'NONE' });
  const [selector, setSelector] = useState<keyof typeof selectors | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [scoreTouched, setScoreTouched] = useState(false);
  const submitting = useRef(false);
  const save = useMutation({
    // Never replay an offline draft after the learner leaves this screen.
    networkMode: 'always',
    mutationFn: async (patch: LearnerProfileEdit) => {
      if (!onlineManager.isOnline()) throw new ApiError({ kind: 'network' });
      return updateLearnerProfile(client, patch);
    },
    onSuccess: saved => {
      onSaved(saved);
      if (navigation.isFocused()) router.dismissTo(APP_ROUTES.profile);
    },
  });
  const parsedMinutes = parseOnboardingNumber(minutes) ?? NaN;
  const parsedScore = !target.trim() ? null : parseOnboardingNumber(target) ?? NaN;
  const minutesValid = isValidDailyMinutes(parsedMinutes);
  const scoreValid = parsedScore === null || isValidToeicTargetScore(parsedScore);

  // A learner can also update their profile on another device. PATCH only edited fields;
  // null deliberately clears a nullable value whereas an omitted field preserves it.
  const displayName = name.trim() || null;
  const focusArea = choices.focusArea === 'NONE' ? null : choices.focusArea;
  const patch: LearnerProfileEdit = {};
  if (name.trim() !== initialDisplayName) patch.displayName = displayName;
  if (choices.goal !== profile.goal) patch.goal = choices.goal;
  if (choices.currentLevel !== profile.currentLevel) patch.currentLevel = choices.currentLevel;
  if (focusArea !== profile.focusArea) patch.focusArea = focusArea;
  if (parsedMinutes !== profile.dailyMinutes) patch.dailyMinutes = parsedMinutes;
  if (parsedScore !== profile.toeicTargetScore) patch.toeicTargetScore = parsedScore;
  const changed = Object.keys(patch).length > 0;

  function label(field: keyof typeof selectors, value: string) {
    if (field === 'goal') return t(`onboarding.goals.${value}`, { defaultValue: value });
    if (field === 'currentLevel') return t(`onboarding.levels.${value}`, { defaultValue: value });
    return t(`profile.focusOptions.${value}`, { defaultValue: value });
  }

  async function submit() {
    setAttempted(true);
    if (!online || !changed || !minutesValid || !scoreValid || submitting.current) return;
    submitting.current = true;
    try {
      await save.mutateAsync(patch);
    } catch {
      // Keep the draft available for retry.
    } finally {
      submitting.current = false;
    }
  }

  return <>
    <Input label={t('profile.displayName')} value={name} onChangeText={setName} maxLength={80} editable={!save.isPending} />
    <ListSection title={t('profile.studyPreferences')}>
      {(Object.keys(selectors) as (keyof typeof selectors)[]).map((field, index) => <ListItem key={field} className={index ? 'border-t border-border' : undefined}
        title={t(`profile.${field}`)} subtitle={label(field, choices[field])} showChevron
        disabled={save.isPending} onPress={() => setSelector(field)} />)}
    </ListSection>
    <Input label={t('onboarding.dailyMinutesLabel')} value={minutes} keyboardType="number-pad"
      onChangeText={setMinutes} maxLength={4} editable={!save.isPending}
      helperText={t('profile.minutesRange')}
      error={attempted && !minutesValid ? t('profile.minutesRange') : undefined} />
    <View className="gap-2">
      <Input label={t('onboarding.toeicTargetTitle')} value={target} keyboardType="number-pad"
        onChangeText={setTarget} onBlur={() => setScoreTouched(true)}
        maxLength={4} editable={!save.isPending}
        helperText={t('profile.optionalScore')}
        rightAction={target ? <Button size="sm" className="min-h-11 px-2" variant="ghost" labelClassName="text-primary"
          disabled={save.isPending} onPress={() => setTarget('')}>{t('profile.clearScore')}</Button> : undefined}
        error={(attempted || scoreTouched) && !scoreValid ? t('onboarding.toeicInvalid') : undefined} />
      <View className="flex-row flex-wrap gap-2">
        {TOEIC_SCORE_PRESETS.map(score => <Button key={score}
          accessibilityLabel={t('profile.toeicGoal', { score })}
          accessibilityState={{ selected: parsedScore === score }}
          className="min-h-11 min-w-16 flex-1 px-2" variant={parsedScore === score ? 'soft' : 'outline'}
          disabled={save.isPending} onPress={() => setTarget(String(score))}>{score.toString()}</Button>)}
      </View>
      {profile.toeicTargetScore != null && parsedScore === null ? (
        <Text variant="caption" accessibilityLiveRegion="polite">{t('profile.scoreWillClear')}</Text>
      ) : null}
    </View>
    {!online ? <Text variant="caption" accessibilityLiveRegion="polite">{t('profile.offline')}</Text>
      : save.isError ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">{t('profile.saveFailed')}</Text> : null}
    <Button disabled={!online || !changed} loading={save.isPending} onPress={() => void submit()}>{t('common:actions.save')}</Button>
    <Sheet
      open={Boolean(selector)}
      title={selector ? t(`profile.${selector}`) : ''}
      closeLabel={t('common:actions.close')}
      onClose={() => setSelector(null)}
    >
      {selector ? <RadioGroup value={choices[selector]} accessibilityLabel={t(`profile.${selector}`)}
        options={selectors[selector].map(value => ({ value, label: label(selector, value) }))}
        onValueChange={value => {
          setChoices(previous => ({ ...previous, [selector]: value }));
          setSelector(null);
        }} /> : null}
    </Sheet>
  </>;
}
