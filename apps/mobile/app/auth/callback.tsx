import { Link, Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { APP_ROUTES } from '@/navigation/routes';

export default function AuthCallbackScreen() {
  const session = useSession();
  const params = useLocalSearchParams<{
    code?: string | string[];
    error?: string | string[];
    state?: string | string[];
  }>();
  const { t } = useTranslation('mobile');
  const code = firstParam(params.code);
  const error = firstParam(params.error);
  const state = firstParam(params.state);

  useEffect(() => {
    if (!session.callbackReady || (!code && !error)) return;
    void session.completeAuthorizationCallback({ code, error, state });
  }, [code, error, session.callbackReady, session.completeAuthorizationCallback, state]);

  if (session.error) {
    return (
      <Screen scroll={false} className="justify-center px-7">
        <ErrorState message={t(`auth.${session.error}`)} />
        <Link className="mt-4" href={APP_ROUTES.signIn} asChild>
          <Button variant="outline">{t('auth.signIn')}</Button>
        </Link>
      </Screen>
    );
  }

  if (session.status === 'authenticated') {
    return <Redirect href={APP_ROUTES.tabs.home} />;
  }

  const hasAuthorizationResponse = Boolean(code || error);
  if (session.status === 'unauthenticated' && !hasAuthorizationResponse) {
    return <Redirect href={APP_ROUTES.signIn} />;
  }

  return (
    <Screen scroll={false} className="justify-center">
      <LoadingState label={t('auth.preparing')} />
    </Screen>
  );
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
