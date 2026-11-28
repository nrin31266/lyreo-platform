import { Link } from 'expo-router';
import { BookOpen } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { APP_ROUTES } from '@/navigation/routes';

export default function LearnTabScreen() {
  const { t } = useTranslation('mobile');

  return (
    <Screen edges={['top']}>
      <Text variant="eyebrow">{t('tabs.learn')}</Text>
      <Text variant="display">{t('tabs.learnTitle')}</Text>
      <Card className="gap-3">
        <Icon icon={BookOpen} tone="primary" size={24} />
        <Text className="leading-6 text-muted-foreground">{t('tabs.learnSubtitle')}</Text>
        <Link href={APP_ROUTES.lesson} asChild>
          <Button>{t('tabs.learnLessonCta')}</Button>
        </Link>
        <Link href={APP_ROUTES.progress} asChild>
          <Button variant="outline">{t('tabs.learnProgressCta')}</Button>
        </Link>
      </Card>
    </Screen>
  );
}
