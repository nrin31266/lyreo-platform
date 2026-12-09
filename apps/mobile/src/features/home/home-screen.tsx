import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCoreResource } from '@/api/use-core-resource';
import { HomeTopBar } from '@/components/navigation/home-top-bar';
import { StudyLaunchCard } from '@/components/study/study-launch-card';
import { AdaptiveSplit } from '@/components/ui/adaptive-split';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { ONBOARDING_GOALS } from '@/features/onboarding/validation';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { type GamificationSummary, ProgressSummary } from '@/features/progress/progress-summary';
import { APP_ROUTES } from '@/navigation/routes';

export function HomeScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const name = profile?.displayName?.trim()
    || (gate?.status === 'ready' ? gate.me.displayName?.trim() : undefined);
  const { resource: gamification } = useCoreResource<GamificationSummary>('/api/v1/gamification/summary');
  const { isPlus } = useEntitlements();
  const summary = gamification.status === 'ready' ? gamification.data : null;
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const goal = ONBOARDING_GOALS.find(value => value === profile?.goal && value !== 'UNDECIDED');
  const goalLabel = goal === 'TOEIC' ? goal : goal ? t(`onboarding.goals.${goal}`) : undefined;
  const level = profile?.currentLevel?.match(/^[ABC][12]$/)?.[0];
  const statusLabel = [goalLabel, level].filter(Boolean).join(' · ');

  return (
    <Screen edges={['top']}>
      <View className="gap-2">
        <HomeTopBar
          learningContext={statusLabel}
          avatar={{
            name: name || (gate?.status === 'ready' ? gate.me.email : null) || '',
            uri: profile?.avatarUrl,
            preset: profile?.avatarPreset,
            plus: isPlus,
          }}
          onOpenProfile={() => router.navigate(APP_ROUTES.profile)}
        />
        <View className="gap-1">
          <Text accessibilityRole="header" variant="h2">
            {name ? t('home.greeting', { name }) : t('tabs.home')}
          </Text>
          {profile?.dailyMinutes ? (
            <Text variant="caption" numeric>
              {t('home.dailyGoal', { minutes: number.format(profile.dailyMinutes) })}
            </Text>
          ) : null}
        </View>
      </View>

      <AdaptiveSplit
        primary={(
          <>
            <StudyLaunchCard href={APP_ROUTES.lessons} title={t('lesson.previewTitle')}
              action={t('home.sampleAction')} mascot="listening" />
            {summary ? <ProgressSummary summary={summary} onPress={() => router.push(APP_ROUTES.progress)} /> : null}
          </>
        )}
        secondary={<LearnerProgress summary />}
      />
    </Screen>
  );
}
