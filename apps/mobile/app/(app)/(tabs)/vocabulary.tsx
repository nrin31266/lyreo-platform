import { BookMarked } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';

export default function VocabularyTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <Text variant="eyebrow">{t('tabs.vocabulary')}</Text>
      <Text variant="display">{t('tabs.vocabularyTitle')}</Text>
      <Card className="gap-3">
        <Icon icon={BookMarked} tone="primary" size={24} />
        <Text className="leading-6 text-muted-foreground">{t('tabs.vocabularySubtitle')}</Text>
      </Card>
    </Screen>
  );
}
