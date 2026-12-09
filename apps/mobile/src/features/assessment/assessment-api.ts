import type { ApiClient } from '@/api/client';
import type {
  AssessmentCheckResponse,
  AssessmentDomain,
  AssessmentHistoryPage,
  AssessmentSessionStatus,
  AssessmentSessionView,
} from './assessment-types';

export type ListAssessmentSessionsParams = {
  domain: AssessmentDomain;
  status?: AssessmentSessionStatus;
  catalogId?: string;
  page?: number;
  size?: number;
};

export function listAssessmentSessions(
  client: ApiClient,
  params: ListAssessmentSessionsParams,
  signal?: AbortSignal,
): Promise<AssessmentHistoryPage> {
  if (params.domain !== 'grammar' && params.domain !== 'toeic') {
    throw new Error('Assessment domain is required');
  }
  const query = new URLSearchParams({ domain: params.domain });
  if (params.status) query.set('status', params.status);
  if (params.catalogId) query.set('catalogId', params.catalogId);
  query.set('page', String(params.page ?? 0));
  query.set('size', String(params.size ?? 20));
  return client.request<AssessmentHistoryPage>(`/api/v1/assessment-sessions?${query.toString()}`, {
    signal,
  });
}

export function getAssessmentSession(
  client: ApiClient,
  sessionId: string,
  signal?: AbortSignal,
): Promise<AssessmentSessionView> {
  return client.request<AssessmentSessionView>(
    `/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}`,
    { signal },
  );
}

export function saveAssessmentAnswers(
  client: ApiClient,
  sessionId: string,
  input: { revision: number; answers: Record<string, string> },
  signal?: AbortSignal,
): Promise<AssessmentSessionView> {
  return client.request<AssessmentSessionView>(
    `/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/answers`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
      signal,
    },
  );
}

export function submitAssessmentSession(
  client: ApiClient,
  sessionId: string,
  input: { revision: number; answers?: Record<string, string> },
  signal?: AbortSignal,
): Promise<AssessmentSessionView> {
  return client.request<AssessmentSessionView>(
    `/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify(input),
      signal,
    },
  );
}

export function checkAssessmentQuestion(
  client: ApiClient,
  sessionId: string,
  questionId: string,
  input: { revision: number; answer: string },
  signal?: AbortSignal,
): Promise<AssessmentCheckResponse> {
  return client.request<AssessmentCheckResponse>(
    `/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}/check`,
    {
      method: 'POST',
      body: JSON.stringify(input),
      signal,
    },
  );
}

export function assessmentMediaPath(sessionId: string, assetId: string): string {
  return `/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/media/${encodeURIComponent(assetId)}`;
}

export function discardAssessmentSession(
  client: ApiClient,
  sessionId: string,
  signal?: AbortSignal,
): Promise<void> {
  return client.request<void>(`/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    signal,
  });
}
