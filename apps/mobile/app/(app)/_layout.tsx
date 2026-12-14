import { Redirect, useSegments } from 'expo-router';
import { Stack } from 'expo-router/stack';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { ErrorState } from '@/components/states/error-state';
import { LaunchScreen } from '@/components/states/launch-screen';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { LearnerGateProvider, useOptionalLearnerGate } from '@/features/account/learner-gate';
import { TutorProvider } from '@/features/chat/tutor-provider';
import { APP_ROUTES } from '@/navigation/routes';
import { useAppTheme } from '@/providers/AppThemeProvider';

function AppGateStack() {
  const { colors } = useAppTheme();
  const { signOut } = useSession();
  const gate = useOptionalLearnerGate();
  const segments = useSegments();
  const { t } = useTranslation(['mobile', 'common']);

  const isOnOnboardingRoute = (segments as string[]).includes('onboarding');

  if (gate?.status === 'loading') {
    return <LaunchScreen />;
  }

  if (gate?.status === 'error') {
    return (
      <Screen scroll={false} className="justify-center gap-4">
        <ErrorState message={t('mobile:account.gateError')} onRetry={gate.reload} />
        <Button variant="outline" size="lg" onPress={() => void signOut()}>
          {t('common:actions.signOut')}
        </Button>
      </Screen>
    );
  }

  if (gate?.status === 'ready' && !gate.onboarded && !isOnOnboardingRoute) {
    return (
      <>
        <LaunchScreen />
        <Redirect href={APP_ROUTES.onboarding} />
      </>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="onboarding" />
      <Stack.Screen name="lessons/index" />
      <Stack.Screen name="lessons/create" />
      <Stack.Screen name="lessons/personal/[lessonId]" />
      <Stack.Screen name="lessons/[lessonId]/index" />
      <Stack.Screen name="lessons/[lessonId]/activities/[activityId]" />
      <Stack.Screen name="curriculum/index" />
      <Stack.Screen name="curriculum/[pathId]" />
      <Stack.Screen name="lexicon" />
      <Stack.Screen name="lexicon-entry" />
      <Stack.Screen name="vocabulary-pack" />
      <Stack.Screen name="vocabulary-unit" />
      <Stack.Screen name="vocabulary-entry" />
      <Stack.Screen name="vocabulary-flashcards" />
      <Stack.Screen name="vocabulary-guess" />
      <Stack.Screen name="vocabulary-practice" />
      <Stack.Screen name="vocabulary-history" />
      <Stack.Screen name="vocabulary-collection" />
      <Stack.Screen name="vocabulary-due" />
      <Stack.Screen name="grammar-catalog" />
      <Stack.Screen name="grammar-session" />
      <Stack.Screen name="grammar-history" />
      <Stack.Screen name="toeic-collection" />
      <Stack.Screen name="toeic-test" />
      <Stack.Screen name="toeic-session" />
      <Stack.Screen name="toeic-history" />
      <Stack.Screen name="profile" />
      <Stack.Screen name="profile-edit" />
      <Stack.Screen name="profile-avatar" />
      <Stack.Screen name="plan" />
      <Stack.Screen name="progress" />
      <Stack.Screen name="settings" />
      <Stack.Screen name="sources" />
      <Stack.Screen name="tutor/index" />
      <Stack.Screen name="tutor/[conversationId]" />
    </Stack>
  );
}

export default function AppLayout() {
  return (
    <LearnerGateProvider>
      <TutorProvider><AppGateStack /></TutorProvider>
    </LearnerGateProvider>
  );
}
