import { Link } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';
import { APP_ROUTES } from '@/navigation/routes';

export default function LearnTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <ScreenHeader title={t('tabs.learnTitle')} />
      <Card padding="lg" className="gap-3">
        <View className="flex-row items-center gap-3">
          <Text className="flex-1 text-muted-foreground">{t('tabs.learnSubtitle')}</Text>
          <Mascot mood="explorer" size="lg" />
        </View>
        <Link href={APP_ROUTES.lesson} asChild>
          <Button fullWidth>{t('tabs.learnLessonCta')}</Button>
        </Link>
        <Link href={APP_ROUTES.progress} asChild>
          <Button variant="outline" fullWidth>{t('tabs.learnProgressCta')}</Button>
        </Link>
      </Card>
    </Screen>
  );
}
