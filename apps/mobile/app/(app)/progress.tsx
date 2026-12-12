import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/navigation/back-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { Rewards } from '@/features/progress/rewards';
import { SectionHeader } from '@/components/ui/section-header';

export default function ProgressScreen() {
  const { t } = useTranslation('mobile');
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('progress.back')} />
      <ScreenHeader title={t('progress.title')} />
      <Rewards />
      <SectionHeader title={t('rewards.learningProgress')} />
      <LearnerProgress />
    </Screen>
  );
}
