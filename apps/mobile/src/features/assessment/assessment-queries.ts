import {
  useInfiniteQuery,
  useQuery,
  type QueryClient,
} from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import {
  getAssessmentSession,
  listAssessmentSessions,
  type ListAssessmentSessionsParams,
} from './assessment-api';
import type { AssessmentDomain } from './assessment-types';

export function useAssessmentSessions(
  params: ListAssessmentSessionsParams,
  options?: { enabled?: boolean },
) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.assessment.sessions(params.domain, {
      status: params.status,
      catalogId: params.catalogId,
      page: params.page ?? 0,
      size: params.size ?? 20,
    }),
    queryFn: ({ signal }) => listAssessmentSessions(client, params, signal),
    refetchOnMount: params.status === 'OPEN' ? 'always' : true,
    enabled: options?.enabled ?? true,
  });
}

export function useAssessmentSessionsInfinite(
  params: Omit<ListAssessmentSessionsParams, 'page'>,
  options?: { enabled?: boolean },
) {
  const client = useApiClient();
  const size = params.size ?? 20;
  return useInfiniteQuery({
    queryKey: queryKeys.assessment.sessions(params.domain, {
      status: params.status,
      catalogId: params.catalogId,
      size,
    }),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      listAssessmentSessions(client, { ...params, page: pageParam, size }, signal),
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    enabled: options?.enabled ?? true,
  });
}

export function useAssessmentSession(sessionId: string | undefined, enabled = true) {
  const client = useApiClient();
  return useQuery({
    queryKey: queryKeys.assessment.session(sessionId ?? 'none'),
    queryFn: ({ signal }) => getAssessmentSession(client, sessionId!, signal),
    refetchOnMount: 'always',
    enabled: Boolean(sessionId && enabled),
  });
}

export async function invalidateAfterAssessmentSubmit(
  queryClient: QueryClient,
  domain: AssessmentDomain,
): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions(domain) }),
    ...(domain === 'toeic' ? [queryClient.invalidateQueries({ queryKey: queryKeys.toeic.all() })] : []),
    queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
    queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() }),
  ]);
}
