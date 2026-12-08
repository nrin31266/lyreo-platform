import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient } from '@/api/client';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import {
  fetchGrammarCatalogPage,
  fetchGrammarDifficultyLevels,
  startGrammarDifficultySession,
  startGrammarSession,
} from '../grammar-api';
import { readGrammarCurriculumStatus } from '../grammar-curriculum';
import {
  defaultGrammarQuestionCount,
  grammarDescription,
  grammarQuestionCountPresets,
  grammarTitle,
  isGrammarCatalogLocked,
} from '../grammar-presentation';

test('grammar-api sends subtopicIds only on topic and sends Idempotency-Key', async () => {
  const calls: Array<{ path: string; init?: RequestInit }> = [];
  const client: ApiClient = {
    request: async <T,>(path: string, init?: RequestInit) => {
      calls.push({ path, init });
      return {} as T;
    },
  };

  await fetchGrammarCatalogPage(client, { kind: 'subtopic', parentId: 'topic-1', page: 1, size: 50 });
  await startGrammarSession(client, {
    kind: 'topic',
    id: 'topic-1',
    limit: 20,
    subtopicIds: ['sub-1', 'sub-2'],
    idempotencyKey: 'idem-1',
  });
  await startGrammarSession(client, {
    kind: 'bank',
    id: 'bank-1',
    limit: 15,
    subtopicIds: ['should-strip'],
    idempotencyKey: 'idem-2',
  });
  await fetchGrammarDifficultyLevels(client);
  await startGrammarDifficultySession(client, {
    level: 3,
    limit: 10,
    idempotencyKey: 'idem-3',
  });

  assert.equal(
    calls[0].path,
    '/api/v1/grammar/catalogs/subtopic/page?page=1&size=50&parentId=topic-1',
  );
  assert.equal(calls[1].path, '/api/v1/grammar/catalogs/topic/topic-1/sessions');
  assert.deepEqual(JSON.parse(calls[1].init?.body as string), {
    limit: 20,
    subtopicIds: ['sub-1', 'sub-2'],
  });
  assert.equal((calls[1].init?.headers as Record<string, string>)['Idempotency-Key'], 'idem-1');

  assert.equal(calls[2].path, '/api/v1/grammar/catalogs/bank/bank-1/sessions');
  assert.deepEqual(JSON.parse(calls[2].init?.body as string), { limit: 15 });

  assert.equal(calls[3].path, '/api/v1/grammar/difficulty-levels');
  assert.equal(calls[4].path, '/api/v1/grammar/difficulty-levels/3/sessions');
  assert.deepEqual(JSON.parse(calls[4].init?.body as string), { limit: 10 });
});

test('grammar-presentation handles bilingual text, presets, and parent lock inheritance', () => {
  const item = {
    title: 'Thì hiện tại',
    titleEn: 'Present Tenses',
    description: 'Mô tả VI',
    descriptionEn: 'English desc',
  };
  assert.equal(grammarTitle(item, 'vi-VN'), 'Thì hiện tại');
  assert.equal(grammarTitle(item, 'en-US'), 'Present Tenses');
  assert.equal(grammarDescription(item, 'en'), 'English desc');
  assert.equal(grammarTitle({ title: 'Only VI', titleEn: null }, 'en'), 'Only VI');

  assert.deepEqual(grammarQuestionCountPresets(0), []);
  assert.deepEqual(grammarQuestionCountPresets(8), [5, 8]);
  assert.deepEqual(grammarQuestionCountPresets(120), [5, 10, 20, 30, 50]);
  assert.equal(defaultGrammarQuestionCount(8), 8);
  assert.equal(defaultGrammarQuestionCount(40, 25), 25);

  assert.equal(
    isGrammarCatalogLocked({ locked: true, accessMode: 'FEATURE', requiredFeatureKey: 'grammar.advanced' }),
    true,
  );
  assert.equal(
    isGrammarCatalogLocked(
      { locked: false, accessMode: 'FEATURE', requiredFeatureKey: 'grammar.advanced' },
      { isLoading: false, isError: false, getFeature: () => ({ featureKey: 'grammar.advanced', tier: 'FREE', granted: false, lockReason: 'FEATURE_GRANT_REQUIRED', limitType: 'GRANT', limit: null, used: null, remaining: null, resetAt: null }) },
    ),
    true,
  );
  assert.equal(
    isGrammarCatalogLocked(
      { locked: false, accessMode: 'FEATURE', requiredFeatureKey: 'grammar.advanced' },
      { isLoading: false, isError: false, getFeature: () => ({ featureKey: 'grammar.advanced', tier: 'PLUS', granted: true, lockReason: null, limitType: 'GRANT', limit: null, used: null, remaining: null, resetAt: null }) },
    ),
    false,
  );
});

test('readGrammarCurriculumStatus validates GRAMMAR_PRACTICE completion', () => {
  const path = {
    id: 'path-1',
    locked: false,
    sections: [
      {
        items: [
          {
            id: 'item-1',
            contentType: 'GRAMMAR_PRACTICE',
            progressStatus: 'COMPLETED',
          },
        ],
      },
    ],
  };
  const session = {
    id: 'sess-1',
    domain: 'grammar',
    catalogId: 'topic-1',
    mode: 'PRACTICE',
    revision: 2,
    status: 'SUBMITTED',
    createdAt: '2026-12-08T00:00:00Z',
    expiresAt: '2026-12-09T00:00:00Z',
    title: 'Tenses',
    questions: [],
    groups: [],
    answers: {},
    result: {
      listeningCorrect: 0,
      listeningTotal: 0,
      readingCorrect: 0,
      readingTotal: 0,
      correct: 8,
      total: 10,
      accuracyPercent: 80,
      listeningScaledScore: null,
      readingScaledScore: null,
      totalScaledScore: null,
      questions: [],
      groups: [],
    },
  } as AssessmentSessionView;

  assert.equal(
    readGrammarCurriculumStatus(
      path,
      {
        pathId: 'path-1',
        itemId: 'item-1',
        contentType: 'GRAMMAR_PRACTICE',
        config: { questionCount: 10 },
      },
      session,
    ),
    'completed',
  );
});
