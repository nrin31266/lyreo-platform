import type { ApiClient } from '@/api/client';

export type CurrentUser = {
  id: string;
  subject: string;
  email: string;
  roles?: string[];
  displayName?: string;
};

export const LEARNER_ROLE = 'LEARNER';

export function getCurrentUser(client: ApiClient, signal?: AbortSignal): Promise<CurrentUser> {
  return client.request<CurrentUser>('/api/v1/me', { signal });
}

export function hasLearnerRole(user: Pick<CurrentUser, 'roles'> | null | undefined): boolean {
  return Array.isArray(user?.roles) && user.roles.includes(LEARNER_ROLE);
}
