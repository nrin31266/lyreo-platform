import type { ApiClient } from '@/api/client';
import type { LearnerProfileDto } from '@/features/onboarding/api';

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

export type LearnerProfileEdit = {
  displayName?: string | null;
  goal?: string;
  currentLevel?: string;
  dailyMinutes?: number;
  focusArea?: string | null;
  toeicTargetScore?: number | null;
  avatarPreset?: string | null;
};

export function updateLearnerProfile(client: ApiClient, patch: LearnerProfileEdit) {
  return client.request<LearnerProfileDto>('/api/v1/learner/profile', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function uploadLearnerAvatar(client: ApiClient, file: Blob) {
  if (!client.requestMultipart) throw new Error('Profile photo upload is unavailable');
  return client.requestMultipart<LearnerProfileDto>('/api/v1/learner/profile/avatar', () => {
    const form = new FormData();
    form.append('file', file);
    return form;
  }, { method: 'PUT' });
}
