import type { ApiClient } from '@/api/client';
import type { PracticeStartInput } from '@/navigation/vocabulary-practice-route';
import type { PracticeMode } from './study-types';
import type {
  PracticeCheckResult,
  PracticeSessionPage,
  StandardPracticeSession,
} from './study-practice-types';

const ROOT = '/api/v1/vocabulary';

export function createPracticeSession(
  client: ApiClient,
  input: PracticeStartInput,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<StandardPracticeSession> {
  const path =
    input.scope.type === 'UNIT'
      ? `${ROOT}/units/${input.scope.id}/sessions`
      : `${ROOT}/packs/${input.scope.id}/sessions`;
  return client.request<StandardPracticeSession>(path, {
    method: 'POST',
    idempotencyKey,
    signal,
    body: JSON.stringify({
      mode: input.mode,
      ...(input.modes?.length ? { modes: input.modes } : {}),
      limit: input.limit,
      ...(input.entryIds?.length ? { entryIds: input.entryIds } : {}),
    }),
  });
}

export function listPracticeSessions(
  client: ApiClient,
  params?: { packId?: string; unitId?: string; status?: 'OPEN' | 'SUBMITTED' | 'EXPIRED'; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<PracticeSessionPage> {
  const qs = new URLSearchParams();
  if (params?.packId) qs.set('packId', params.packId);
  if (params?.unitId) qs.set('unitId', params.unitId);
  if (params?.status) qs.set('status', params.status);
  if (params?.page !== undefined) qs.set('page', String(params.page));
  if (params?.size !== undefined) qs.set('size', String(params.size));
  const query = qs.toString();
  return client.request<PracticeSessionPage>(`${ROOT}/sessions${query ? `?${query}` : ''}`, { signal });
}

export function getPracticeSession(
  client: ApiClient,
  sessionId: string,
  signal?: AbortSignal,
): Promise<StandardPracticeSession> {
  return client.request<StandardPracticeSession>(`${ROOT}/sessions/${sessionId}`, { signal });
}

export function savePracticeAnswers(
  client: ApiClient,
  sessionId: string,
  revision: number,
  answers: Record<string, string>,
  signal?: AbortSignal,
): Promise<StandardPracticeSession> {
  return client.request<StandardPracticeSession>(`${ROOT}/sessions/${sessionId}/answers`, {
    method: 'PUT',
    body: JSON.stringify({ revision, answers }),
    signal,
  });
}

export function checkPracticeQuestion(
  client: ApiClient,
  sessionId: string,
  questionId: string,
  input: { revision: number; answer?: string; giveUp: boolean },
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<PracticeCheckResult> {
  return client.request<PracticeCheckResult>(
    `${ROOT}/sessions/${sessionId}/questions/${questionId}/check`,
    {
      method: 'POST',
      idempotencyKey,
      body: JSON.stringify({
        revision: input.revision,
        giveUp: input.giveUp,
        ...(input.giveUp ? {} : { answer: input.answer ?? '' }),
      }),
      signal,
    },
  );
}

export function submitPracticeSession(
  client: ApiClient,
  sessionId: string,
  revision: number,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<StandardPracticeSession> {
  return client.request<StandardPracticeSession>(`${ROOT}/sessions/${sessionId}/submit`, {
    method: 'POST',
    idempotencyKey,
    body: JSON.stringify({ revision }),
    signal,
  });
}

export function switchPracticeSessionMode(
  client: ApiClient,
  sessionId: string,
  input: {
    mode: PracticeMode;
    modes?: PracticeStartInput['modes'];
    limit?: number;
    interactionVersion?: number;
    revision?: number;
  },
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<StandardPracticeSession> {
  return client.request<StandardPracticeSession>(`${ROOT}/sessions/${sessionId}/mode`, {
    method: 'PUT',
    idempotencyKey,
    body: JSON.stringify({
      mode: input.mode,
      ...(input.modes?.length ? { modes: input.modes } : {}),
      ...(input.limit !== undefined ? { limit: input.limit } : {}),
      ...(input.interactionVersion !== undefined ? { interactionVersion: input.interactionVersion } : {}),
      ...(input.revision !== undefined ? { revision: input.revision } : {}),
    }),
    signal,
  });
}

export function discardPracticeSession(
  client: ApiClient,
  sessionId: string,
  signal?: AbortSignal,
): Promise<void> {
  return client.request<void>(`${ROOT}/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
    signal,
  });
}
