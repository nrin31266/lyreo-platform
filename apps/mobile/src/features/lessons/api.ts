import type { ApiClient } from '@/api/client';
import type {
  DictationAttemptResult,
  DictationHintLevel,
  DictationProgressResult,
  LessonActivity,
  LessonCatalogPage,
  LessonCategoryFilter,
  LessonChannelFilter,
  LessonDetail,
} from './types';

export type LessonCatalogFilters = {
  q?: string;
  categoryId?: string;
  channelId?: string;
  cefr?: string;
  sourceType?: string;
  activity?: string;
};

export type LessonActivityOptions = {
  hintLevel?: DictationHintLevel;
  properNounHints?: boolean;
  wordPool?: boolean;
  sentenceIds?: string[];
};

export function buildLessonCatalogPath(
  filters: LessonCatalogFilters,
  page: number,
  size: number,
): string {
  const params = new URLSearchParams();
  const query = filters.q?.trim();
  if (query) params.set('q', query);
  if (filters.categoryId) params.set('categoryId', filters.categoryId);
  if (filters.channelId) params.set('channelId', filters.channelId);
  if (filters.cefr) params.set('cefr', filters.cefr);
  if (filters.sourceType) params.set('sourceType', filters.sourceType);
  if (filters.activity) params.set('activity', filters.activity);
  params.set('page', String(Math.max(0, page)));
  params.set('size', String(size));
  return `/api/v1/lessons?${params.toString()}`;
}

export function buildLessonActivityPath(
  lessonId: string,
  activityId: string,
  options: LessonActivityOptions = {},
): string {
  const params = new URLSearchParams();
  if (options.hintLevel) params.set('hintLevel', options.hintLevel);
  if (options.properNounHints !== undefined) {
    params.set('properNounHints', String(options.properNounHints));
  }
  if (options.wordPool !== undefined) params.set('wordPool', String(options.wordPool));
  for (const sentenceId of options.sentenceIds ?? []) {
    params.append('sentenceIds', sentenceId);
  }
  const query = params.toString();
  return `/api/v1/lessons/${lessonId}/activities/${activityId}${query ? `?${query}` : ''}`;
}

export function getLessonCatalog(
  client: ApiClient,
  filters: LessonCatalogFilters,
  page: number,
  size: number,
  signal?: AbortSignal,
): Promise<LessonCatalogPage> {
  return client.request(buildLessonCatalogPath(filters, page, size), { signal });
}

export function getLessonCategories(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<LessonCategoryFilter[]> {
  return client.request('/api/v1/lessons/categories', { signal });
}

export function getLessonChannels(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<LessonChannelFilter[]> {
  return client.request('/api/v1/lessons/channels', { signal });
}

export function getLessonDetail(
  client: ApiClient,
  lessonId: string,
  signal?: AbortSignal,
): Promise<LessonDetail> {
  return client.request(`/api/v1/lessons/${lessonId}`, { signal });
}

export function getLessonActivity(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  options: LessonActivityOptions,
  signal?: AbortSignal,
): Promise<LessonActivity> {
  return client.request(buildLessonActivityPath(lessonId, activityId, options), { signal });
}

export function submitDictationAttempt(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  sentenceId: string,
  answer: string,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<DictationAttemptResult> {
  return client.request(
    `/api/v1/lessons/${lessonId}/activities/${activityId}/dictation/attempts`,
    {
      method: 'POST',
      body: JSON.stringify({ sentenceId, answer }),
      idempotencyKey,
      signal,
    },
  );
}

export function checkDictationProgress(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  sentenceId: string,
  answer: string,
  revealFull: boolean,
  idempotencyKey?: string,
  signal?: AbortSignal,
): Promise<DictationProgressResult> {
  return client.request(
    `/api/v1/lessons/${lessonId}/activities/${activityId}/dictation/check-progress`,
    {
      method: 'POST',
      body: JSON.stringify({ sentenceId, answer, revealFull }),
      ...(idempotencyKey ? { idempotencyKey } : {}),
      signal,
    },
  );
}

export function completeWatchActivity(
  client: ApiClient,
  lessonId: string,
  activityId: string,
  idempotencyKey: string,
  curriculumItemId?: string,
): Promise<{
  activityId: string;
  status: 'COMPLETED';
  completedItems: number;
  totalItems: number;
  activityCompleted: boolean;
  lessonCompleted: boolean;
}> {
  const scope = curriculumItemId ? `?curriculumItemId=${encodeURIComponent(curriculumItemId)}` : '';
  return client.request(`/api/v1/lessons/${lessonId}/activities/${activityId}/complete${scope}`, {
    method: 'POST',
    idempotencyKey,
  });
}
