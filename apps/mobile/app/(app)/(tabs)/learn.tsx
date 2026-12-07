import { Link } from 'expo-router';
import { ChartNoAxesCombined } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { AdaptiveSplit } from '@/components/ui/adaptive-split';
import { Icon } from '@/components/ui/icon';
import { StudyLaunchCard } from '@/components/study/study-launch-card';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { APP_ROUTES } from '@/navigation/routes';

export default function LearnTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <ScreenHeader title={t('tabs.learnTitle')} description={t('tabs.learnSubtitle')} />
      <AdaptiveSplit
        primary={<StudyLaunchCard href={APP_ROUTES.lesson} title={t('lesson.previewTitle')}
          action={t('tabs.learnLessonCta')} mascot="explorer" />}
        secondary={<Link href={APP_ROUTES.progress} asChild>
          <Button variant="outline" leftIcon={<Icon icon={ChartNoAxesCombined} tone="primary" />} fullWidth>
            {t('tabs.learnProgressCta')}
          </Button>
        </Link>}
      />
    </Screen>
  );
}
