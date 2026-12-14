import { queryOptions } from '@tanstack/react-query';
import type { ApiClient } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import type { CurriculumContentType, CurriculumSliceConfig } from '@/navigation/routes';

export type ItemStatus = 'LOCKED' | 'UNLOCKED' | 'IN_PROGRESS' | 'COMPLETED';
type EnrollmentStatus = 'ACTIVE' | 'COMPLETED' | null;

type PathIdentity = {
  id: string;
  name: string;
  level: string;
  description: string | null;
  coverUrl: string | null;
  coverAssetId?: string | null;
  locked: boolean;
  requiredFeatureKey: string | null;
  enrollmentStatus: EnrollmentStatus;
  completedRequiredItems: number;
};

export type PathSummary = PathIdentity & { requiredItems: number };

export type CurriculumItem = {
  id: string;
  contentType: CurriculumContentType;
  contentReferenceId: string;
  contentTitle: string | null;
  progressStatus: ItemStatus;
  required: boolean;
  config: CurriculumSliceConfig;
};

export type PathDetail = PathIdentity & {
  totalRequiredItems: number;
  sections: { id: string; title: string; items: CurriculumItem[] }[];
};

export type ContinueLearning = { hasNext: false } | {
  hasNext: true;
  pathId: string;
  pathName: string;
  sectionTitle: string;
  itemId: string;
  contentType: CurriculumContentType;
  contentTitle: string | null;
  coverUrl: string | null;
  coverAssetId?: string | null;
  completedRequiredItems: number;
  totalRequiredItems: number;
};

const pathsUrl = '/api/v1/curriculum/paths';
const pathUrl = (pathId: string) => `${pathsUrl}/${encodeURIComponent(pathId)}`;

export const curriculumPaths = (client: ApiClient) => queryOptions({
  queryKey: queryKeys.curriculum.paths(),
  queryFn: ({ signal }) => client.request<PathSummary[]>(pathsUrl, { signal }),
});

export const curriculumPath = (client: ApiClient, pathId: string) => queryOptions({
  queryKey: queryKeys.curriculum.path(pathId),
  queryFn: ({ signal }) => client.request<PathDetail>(pathUrl(pathId), { signal }),
});

export const curriculumContinue = (client: ApiClient) => queryOptions({
  queryKey: queryKeys.curriculum.continueLearning(),
  queryFn: ({ signal }) => client.request<ContinueLearning>('/api/v1/curriculum/continue', { signal }),
});

export function enrollInPath(client: ApiClient, pathId: string) {
  return client.request<PathDetail>(`${pathUrl(pathId)}/enroll`, { method: 'POST' });
}
