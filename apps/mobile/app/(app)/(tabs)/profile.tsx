import { useRouter } from 'expo-router';
import { Bell, Settings, TrendingUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { ListItem } from '@/components/ui/list-item';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AccountSummary } from '@/features/account/account-summary';
import { APP_ROUTES } from '@/navigation/routes';

export default function ProfileTabScreen() {
  const router = useRouter();
  const { signOut } = useSession();
  const { t } = useTranslation(['mobile', 'common']);

  return (
    <Screen edges={['top']}>
      <Text variant="eyebrow">{t('mobile:tabs.profile')}</Text>
      <Text variant="display">{t('mobile:tabs.profileTitle')}</Text>
      <Text className="text-muted-foreground">{t('mobile:tabs.profileSubtitle')}</Text>

      <AccountSummary />

      <Card className="p-2">
        <ListItem
          title={t('mobile:tabs.progressLink')}
          left={<Icon icon={TrendingUp} tone="primary" />}
          showChevron
          onPress={() => router.push(APP_ROUTES.progress)}
        />
        <Divider />
        <ListItem
          title={t('mobile:tabs.notificationsLink')}
          left={<Icon icon={Bell} tone="primary" />}
          showChevron
          onPress={() => router.push(APP_ROUTES.notifications)}
        />
        <Divider />
        <ListItem
          title={t('mobile:tabs.settingsLink')}
          left={<Icon icon={Settings} tone="primary" />}
          showChevron
          onPress={() => router.push(APP_ROUTES.settings)}
        />
      </Card>

      <Button variant="outline" size="lg" onPress={() => void signOut()}>
        {t('common:actions.signOut')}
      </Button>
    </Screen>
  );
}
