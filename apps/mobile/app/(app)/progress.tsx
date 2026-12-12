import { useTranslation } from 'react-i18next';
import { RecentPractice } from '@/features/progress/recent-practice';
import { BackButton } from '@/components/navigation/back-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { LearnerProgress } from '@/features/progress/learner-progress';

export default function ProgressScreen() {
  const { t } = useTranslation('mobile');
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('progress.back')} />
      <ScreenHeader title={t('progress.title')} />
      <LearnerProgress />
      <RecentPractice />
    </Screen>
  );
}
