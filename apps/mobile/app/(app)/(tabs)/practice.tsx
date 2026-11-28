import { GraduationCap } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';

export default function PracticeTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <Text variant="eyebrow">{t('tabs.practice')}</Text>
      <Text variant="display">{t('tabs.practiceTitle')}</Text>
      <Card className="gap-3">
        <Icon icon={GraduationCap} tone="primary" size={24} />
        <Text className="leading-6 text-muted-foreground">{t('tabs.practiceSubtitle')}</Text>
      </Card>
    </Screen>
  );
}
