import type { ApiClient } from '@/api/client';
import { getMobileEnv } from '@/config/env';
import type {
  LessonAttemptPage,
  ShadowingAccepted,
  ShadowingAttemptView,
  ShadowingConstraints,
} from './shadowing-types';

export type LessonAttemptsOptions = {
  activityId?: string;
  activityType?: 'SHADOWING' | 'DICTATION';
  sentenceId?: string;
  page?: number;
  size?: number;
};

export function buildShadowingConstraintsPath(
  lessonId: string,
  activityId: string,
  sentenceId: string,
  revision: number,
): string {
  return `/api/v1/lessons/${lessonId}/activities/${activityId}/shadowing/sentences/${sentenceId}/constraints?revision=${revision}`;
}

export function buildShadowingSubmitPath(
  lessonId: string,
  activityId: string,
  sentenceId: string,
  revision: number,
): string {
  return `/api/v1/lessons/${lessonId}/activities/${activityId}/shadowing/sentences/${sentenceId}/attempts?revision=${revision}`;
}

export function buildShadowingAttemptAudioUrl(attemptId: string): string {
  return `${getMobileEnv().coreApiUrl}/api/v1/shadowing-attempts/${attemptId}/audio`;
}

export function buildLessonAttemptsPath(
  lessonId: string,
  options: LessonAttemptsOptions = {},
): string {
  const params = new URLSearchParams();
  if (options.activityId) params.set('activityId', options.activityId);
  if (options.activityType) params.set('activityType', options.activityType);
  if (options.sentenceId) params.set('sentenceId', options.sentenceId);
  params.set('page', String(Math.max(0, options.page ?? 0)));
  params.set('size', String(Math.max(1, options.size ?? 20)));
  return `/api/v1/lessons/${lessonId}/attempts?${params.toString()}`;
}

export function getShadowingConstraints(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  sentenceId: string,
  revision: number,
  signal?: AbortSignal,
): Promise<ShadowingConstraints> {
  return client.request(
    buildShadowingConstraintsPath(lessonId, activityId, sentenceId, revision),
    { signal },
  );
}

export function submitShadowingAttempt(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  sentenceId: string,
  revision: number,
  createFormData: () => FormData,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<ShadowingAccepted> {
  if (!client.requestMultipart) {
    throw new Error('ApiClient.requestMultipart is required to upload Shadowing audio');
  }
  return client.requestMultipart(
    buildShadowingSubmitPath(lessonId, activityId, sentenceId, revision),
    createFormData,
    {
      method: 'POST',
      idempotencyKey,
      timeoutTier: 'upload',
      signal,
    },
  );
}

export function getShadowingAttempt(
  client: ApiClient,
  attemptId: string,
  signal?: AbortSignal,
): Promise<ShadowingAttemptView> {
  return client.request(`/api/v1/shadowing-attempts/${attemptId}`, { signal });
}

export function cancelShadowingAttempt(
  client: ApiClient,
  attemptId: string,
  signal?: AbortSignal,
): Promise<void> {
  return client.request(`/api/v1/shadowing-attempts/${attemptId}/cancel`, {
    method: 'POST',
    signal,
  });
}

export function getLessonAttempts(
  client: ApiClient,
  lessonId: string,
  options: LessonAttemptsOptions = {},
  signal?: AbortSignal,
): Promise<LessonAttemptPage> {
  return client.request(buildLessonAttemptsPath(lessonId, options), { signal });
}
