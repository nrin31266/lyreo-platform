import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient } from '@/api/client';
import {
  checkAssessmentQuestion,
  getAssessmentSession,
  listAssessmentSessions,
  saveAssessmentAnswers,
  submitAssessmentSession,
} from '../assessment-api';

test('listAssessmentSessions enforces ?domain= and forwards status, catalogId, and pagination', async () => {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const client: ApiClient = {
    request: async <T,>(path: string, init?: RequestInit) => {
      calls.push({ path, init });
      return { items: [], total: 0, page: 0, size: 20, hasMore: false } as T;
    },
  };

  await listAssessmentSessions(client, {
    domain: 'grammar',
    status: 'OPEN',
    catalogId: '11111111-1111-4111-8111-111111111111',
    page: 2,
    size: 10,
  });

  assert.equal(calls.length, 1);
  assert.equal(
    calls[0].path,
    '/api/v1/assessment-sessions?domain=grammar&status=OPEN&catalogId=11111111-1111-4111-8111-111111111111&page=2&size=10',
  );

  assert.throws(
    () => listAssessmentSessions(client, { domain: '' as 'grammar' }),
    /Assessment domain is required/,
  );
});

test('get, save, and submit call exact assessment-session endpoints', async () => {
  const calls: Array<{ path: string; method?: string; body?: string }> = [];
  const client: ApiClient = {
    request: async <T,>(path: string, init?: RequestInit) => {
      calls.push({ path, method: init?.method, body: init?.body as string | undefined });
      return {} as T;
    },
  };

  await getAssessmentSession(client, 'sess-1');
  await saveAssessmentAnswers(client, 'sess-1', { revision: 3, answers: { q1: 'A' } });
  await checkAssessmentQuestion(client, 'sess-1', 'q1', { revision: 4, answer: 'B' });
  await submitAssessmentSession(client, 'sess-1', { revision: 5 });

  assert.deepEqual(calls, [
    { path: '/api/v1/assessment-sessions/sess-1', method: undefined, body: undefined },
    {
      path: '/api/v1/assessment-sessions/sess-1/answers',
      method: 'PUT',
      body: JSON.stringify({ revision: 3, answers: { q1: 'A' } }),
    },
    {
      path: '/api/v1/assessment-sessions/sess-1/questions/q1/check',
      method: 'POST',
      body: JSON.stringify({ revision: 4, answer: 'B' }),
    },
    {
      path: '/api/v1/assessment-sessions/sess-1/submit',
      method: 'POST',
      body: JSON.stringify({ revision: 5 }),
    },
  ]);
});
