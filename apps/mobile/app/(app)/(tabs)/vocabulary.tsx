import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';

export default function VocabularyTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <ScreenHeader title={t('tabs.vocabularyTitle')} />
      <Card padding="lg" className="flex-row items-center gap-3">
        <Text className="flex-1 text-muted-foreground">{t('tabs.vocabularySubtitle')}</Text>
        <Mascot mood="flashcards" size="lg" />
      </Card>
    </Screen>
  );
}
