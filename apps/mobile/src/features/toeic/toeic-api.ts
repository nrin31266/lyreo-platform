import type { ApiClient } from '@/api/client';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import { validToeicParts, type ToeicSessionLaunch } from '@/navigation/toeic-route';
import type { ToeicCatalogItem, ToeicCatalogPage } from './toeic-types';

const CATALOG = '/api/v1/toeic/catalog';

export type ToeicCatalogCollection = {
  year: number | null;
  testCount: number;
  freeCount: number;
  plusCount: number;
};

export type ToeicCatalogFilters = {
  years: number[];
  collections?: ToeicCatalogCollection[];
};
export type ToeicCatalogPageFilter = { year?: number; accessMode?: 'PUBLIC' | 'FEATURE' };

export function fetchToeicCatalogFilters(client: ApiClient, signal?: AbortSignal) {
  return client.request<ToeicCatalogFilters>(`${CATALOG}/filters`, { signal });
}

export function fetchToeicCatalogPage(
  client: ApiClient,
  page: number,
  size: number,
  filter?: ToeicCatalogPageFilter,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ page: String(page), size: String(size) });
  if (filter?.year != null) params.set('year', String(filter.year));
  if (filter?.accessMode) params.set('accessMode', filter.accessMode);
  return client.request<ToeicCatalogPage>(`${CATALOG}/page?${params.toString()}`, { signal });
}

export function fetchToeicCatalogDetail(client: ApiClient, testId: string, signal?: AbortSignal) {
  return client.request<ToeicCatalogItem>(`${CATALOG}/${encodeURIComponent(testId)}`, { signal });
}

export function startToeicSession(
  client: ApiClient,
  launch: Exclude<ToeicSessionLaunch, { kind: 'RESUME' }>,
  idempotencyKey: string,
) {
  const { parts, placementIds, practiceStyle } = launch.kind === 'CREATE_DRILL'
    ? launch
    : { parts: undefined, placementIds: undefined, practiceStyle: undefined };
  if ((parts && placementIds) || (parts && !validToeicParts(parts))) {
    throw new Error('Invalid TOEIC drill selection');
  }
  const mode = launch.kind === 'CREATE_FULL_TEST'
    ? 'FULL_TEST'
    : practiceStyle === 'STUDY'
      ? 'STUDY'
      : 'DRILL';
  return client.request<AssessmentSessionView>(`${CATALOG}/${encodeURIComponent(launch.testId)}/sessions`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
    body: JSON.stringify({
      mode,
      parts,
      placementIds,
    }),
  });
}
