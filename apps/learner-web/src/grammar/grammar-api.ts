import type { ApiClient } from '@/api/client';
import type { AssessmentCheckResponse, AssessmentSessionView } from './types';
import type { GrammarCatalogPage, GrammarCatalogItem } from './types';

export function listTopics(api: ApiClient, signal?: AbortSignal) {
  return api.request<GrammarCatalogPage>('/api/v1/grammar/catalogs/topic/page?page=0&size=50', { signal });
}
export function listSubtopics(api: ApiClient, parentId: string, signal?: AbortSignal) {
  return api.request<GrammarCatalogPage>(`/api/v1/grammar/catalogs/subtopic/page?page=0&size=50&parentId=${encodeURIComponent(parentId)}`, { signal });
}
export function getTopic(api: ApiClient, id: string, signal?: AbortSignal) {
  return api.request<GrammarCatalogItem>(`/api/v1/grammar/catalogs/topic/${encodeURIComponent(id)}`, { signal });
}
export function startSession(api: ApiClient, topicId: string, mode: 'STUDY' | 'PRACTICE', limit: number) {
  return api.request<AssessmentSessionView>(`/api/v1/grammar/catalogs/topic/${encodeURIComponent(topicId)}/sessions`, { method: 'POST', idempotencyKey: crypto.randomUUID(), body: JSON.stringify({ mode, limit: Math.min(50, Math.max(1, limit)) }) });
}
export function getSession(api: ApiClient, sessionId: string, signal?: AbortSignal, onServerDate?: (date: string | null) => void) {
  return api.request<AssessmentSessionView>(`/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}`, { signal, onServerDate });
}
export function checkQuestion(api: ApiClient, sessionId: string, questionId: string, revision: number, answer: string) {
  return api.request<AssessmentCheckResponse>(`/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/questions/${encodeURIComponent(questionId)}/check`, { method: 'POST', body: JSON.stringify({ revision, answer }) });
}
export function saveAnswers(api: ApiClient, sessionId: string, revision: number, answers: Record<string, string>) {
  return api.request<AssessmentSessionView>(`/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/answers`, { method: 'PUT', body: JSON.stringify({ revision, answers }) });
}
export function submitSession(api: ApiClient, sessionId: string, revision: number, answers: Record<string, string>) {
  return api.request<AssessmentSessionView>(`/api/v1/assessment-sessions/${encodeURIComponent(sessionId)}/submit`, { method: 'POST', body: JSON.stringify({ revision, answers }) });
}
