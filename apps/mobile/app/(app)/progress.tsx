import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/navigation/back-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { RecentPractice } from '@/features/progress/recent-practice';
import { Rewards } from '@/features/progress/rewards';

export default function ProgressScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const selected = view === 'rewards' ? 'rewards' : 'learning';
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} />
      <ScreenHeader title={t('progress.title')} />
      <UnderlineTabs
        accessibilityLabel={t('progress.title')}
        value={selected}
        options={[
          { value: 'learning', label: t('rewards.learningProgress') },
          { value: 'rewards', label: t('rewards.title') },
        ]}
        onValueChange={next => router.setParams({ view: next })}
      />
      {selected === 'rewards' ? <Rewards /> : (
        <>
          <LearnerProgress />
          <RecentPractice />
        </>
      )}
    </Screen>
  );
}
