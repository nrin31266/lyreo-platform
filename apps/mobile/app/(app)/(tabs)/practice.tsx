import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';

export default function PracticeTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']} contentWidth="reading">
      <ScreenHeader title={t('tabs.practiceTitle')} />
      <View className="items-start gap-3 rounded-lg bg-primary-subtle p-5">
        <Mascot mood="timer-rush" size="md" />
        <Text className="text-primary-subtle-foreground">{t('tabs.practiceSubtitle')}</Text>
      </View>
    </Screen>
  );
}
