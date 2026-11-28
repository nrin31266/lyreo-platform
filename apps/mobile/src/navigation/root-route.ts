import type { SessionStatus } from '@/auth/session-manager';
import { APP_ROUTES } from './routes';

export type RootRouteDecision =
  | { screen: 'loading' }
  | { screen: 'redirect'; href: typeof APP_ROUTES.signIn | typeof APP_ROUTES.tabs.home };

export function resolveRootRoute(status: SessionStatus): RootRouteDecision {
  switch (status) {
    case 'bootstrapping':
      return { screen: 'loading' };
    case 'unauthenticated':
      return { screen: 'redirect', href: APP_ROUTES.signIn };
    case 'authenticated':
      return { screen: 'redirect', href: APP_ROUTES.tabs.home };
  }
}
