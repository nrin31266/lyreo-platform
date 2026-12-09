import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '@/components/states/error-state';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Screen } from '@/components/ui/screen';
import { APP_ROUTES } from '@/navigation/routes';

export function ToeicInvalidRoute() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  return <Screen>
    <StudySessionHeader
      backLabel={t('settings.back')}
      onBack={() => (router.canGoBack() ? router.back() : router.replace(APP_ROUTES.tabs.practice))}
    />
    <ErrorState message={t('toeic.invalidRoute')} />
  </Screen>;
}
