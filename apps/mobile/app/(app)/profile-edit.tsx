import { useMutation } from '@tanstack/react-query';
import { useNavigation, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { isValidToeicTargetScore, MAX_DAILY_MINUTES, MIN_DAILY_MINUTES, ONBOARDING_GOALS, ONBOARDING_LEVELS } from '@/features/onboarding/validation';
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
  return <Screen contentWidth="form" keyboardAware>
    <BackButton label={t('tabs.profileTitle')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('profile.edit')} />
    {profile && gate ? <ProfileForm profile={profile} onSaved={gate.markOnboarded} /> : <ErrorState />}
  </Screen>;
}

function ProfileForm({ profile, onSaved }: { profile: LearnerProfileDto; onSaved: (profile: LearnerProfileDto) => void }) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const router = useRouter();
  const navigation = useNavigation();
  const [name, setName] = useState(profile.displayName ?? '');
  const [minutes, setMinutes] = useState(String(profile.dailyMinutes));
  const [target, setTarget] = useState(profile.toeicTargetScore?.toString() ?? '');
  const [choices, setChoices] = useState({ goal: profile.goal, currentLevel: profile.currentLevel, focusArea: profile.focusArea ?? 'NONE' });
  const [selector, setSelector] = useState<keyof typeof selectors | null>(null);
  const [attempted, setAttempted] = useState(false);
  const submitting = useRef(false);
  const save = useMutation({
    mutationFn: (patch: LearnerProfileEdit) => updateLearnerProfile(client, patch),
    onSuccess: saved => {
      onSaved(saved);
      if (navigation.isFocused()) router.dismissTo(APP_ROUTES.profile);
    },
  });
  const parsedMinutes = /^\d{1,3}$/.test(minutes.trim()) ? Number(minutes) : NaN;
  const parsedScore = !target.trim() ? null : /^\d{1,3}$/.test(target.trim()) ? Number(target) : NaN;
  const minutesValid = parsedMinutes >= MIN_DAILY_MINUTES && parsedMinutes <= MAX_DAILY_MINUTES;
  const scoreValid = parsedScore === null || isValidToeicTargetScore(parsedScore);

  // A learner can also update their profile on another device. PATCH only edited fields;
  // null deliberately clears a nullable value whereas an omitted field preserves it.
  const displayName = name.trim() || null;
  const focusArea = choices.focusArea === 'NONE' ? null : choices.focusArea;
  const patch: LearnerProfileEdit = {};
  if (displayName !== profile.displayName) patch.displayName = displayName;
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
    if (!changed || !minutesValid || !scoreValid || submitting.current) return;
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
    <ListSection>
      {(Object.keys(selectors) as (keyof typeof selectors)[]).map(field => <ListItem key={field}
        title={t(`profile.${field}`)} subtitle={label(field, choices[field])} showChevron
        disabled={save.isPending} onPress={() => setSelector(field)} />)}
    </ListSection>
    <Input label={t('onboarding.dailyMinutesLabel')} value={minutes} keyboardType="number-pad"
      onChangeText={setMinutes} maxLength={4} editable={!save.isPending}
      helperText={t('profile.minutesRange')}
      error={attempted && !minutesValid ? t('profile.minutesRange') : undefined} />
    <Input label={t('onboarding.toeicTargetTitle')} value={target} keyboardType="number-pad"
      onChangeText={setTarget} maxLength={4} editable={!save.isPending}
      helperText={t('profile.optionalScore')}
      error={attempted && !scoreValid ? t('onboarding.toeicInvalid') : undefined} />
    {save.isError ? <Text variant="caption" className="text-destructive" accessibilityLiveRegion="polite">{t('profile.saveFailed')}</Text> : null}
    <Button disabled={!changed} loading={save.isPending} onPress={() => void submit()}>{t('common:actions.save')}</Button>
    <Sheet open={Boolean(selector)} title={selector ? t(`profile.${selector}`) : ''} onClose={() => setSelector(null)}>
      {selector ? <RadioGroup value={choices[selector]} accessibilityLabel={t(`profile.${selector}`)}
        options={selectors[selector].map(value => ({ value, label: label(selector, value) }))}
        onValueChange={value => {
          setChoices(previous => ({ ...previous, [selector]: value }));
          setSelector(null);
        }} /> : null}
    </Sheet>
  </>;
}
