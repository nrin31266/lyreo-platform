import { Redirect } from 'expo-router';
import { useSession } from '@/auth/use-session';
import { LaunchScreen } from '@/components/states/launch-screen';
import { resolveRootRoute } from '@/navigation/root-route';

export default function IndexRoute() {
  const { status } = useSession();
  const route = resolveRootRoute(status);

  // Redirect navigates on focus. Keep the launch surface behind it until
  // the destination replaces this route instead of painting an empty frame.
  return (
    <>
      <LaunchScreen />
      {route.screen === 'redirect' ? <Redirect href={route.href} /> : null}
    </>
  );
}
