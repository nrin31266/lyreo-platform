import { Redirect } from 'expo-router';
import { APP_ROUTES } from '@/navigation/routes';

export default function AuthCallbackScreen() {
  return <Redirect href={APP_ROUTES.root} />;
}
