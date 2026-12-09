import { Link } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { APP_ROUTES } from '@/navigation/routes';

export default function NotFoundScreen() {
  const { status } = useSession();
  const { t } = useTranslation('mobile');
  return (
    <Screen scroll={false} contentWidth="reading" className="items-start justify-center gap-3">
      <Text className="text-3xl font-extrabold text-foreground">{t('notFound.title')}</Text>
      <Text className="leading-6 text-muted-foreground">{t('notFound.message')}</Text>
      <Link className="mt-2" href={status === 'authenticated' ? APP_ROUTES.tabs.home : APP_ROUTES.signIn} asChild>
        <Button>{t('notFound.action')}</Button>
      </Link>
    </Screen>
  );
}
