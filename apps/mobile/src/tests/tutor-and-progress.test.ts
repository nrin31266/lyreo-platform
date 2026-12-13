import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient, ApiRequestInit } from '@/api/client';
import { ApiError } from '@/api/errors';
import { askTutor } from '@/features/chat/tutor-api';
import type { AssessmentFeedback } from '@/features/assessment/assessment-types';
import { dictionaryExcerpt } from '@/features/chat/study-excerpt';
import { buildGrammarAskAiContext } from '@/features/grammar/grammar-presentation';
import { buildToeicAskAiContext } from '@/features/toeic/toeic-presentation';
import { senseGroups } from '@/features/lexicon/presentation';
import { entry, enSense, viSense } from '@/features/lexicon/__tests__/fixtures';
import { resolveWeaknessAction } from '@/features/progress/weakness-action-router';
import { APP_ROUTES } from '@/navigation/routes';

function clientFor(handle: (path: string, init?: ApiRequestInit) => unknown): ApiClient {
  return { request: async <T>(path: string, init?: ApiRequestInit) => handle(path, init) as T };
}

test('Tutor sends bounded context and uses the caller’s key for a synchronous ask', async () => {
  const request = clientFor((path, init) => {
    assert.equal(path, '/api/v1/chat/ask');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.timeoutTier, 'chat');
    assert.equal(init?.idempotencyKey, 'same-turn-retry');
    assert.deepEqual(JSON.parse(String(init?.body)), {
      conversationId: 'existing-chat', question: 'Explain this answer', learnerLevel: 'B1',
      context: { sourceType: 'grammar_question', title: 'a'.repeat(120), excerpt: 'b'.repeat(1200) },
    });
    return { conversationId: 'existing-chat', messageId: 'reply' };
  });
  await askTutor(request, {
    conversationId: 'existing-chat', question: ' Explain this answer ', learnerLevel: 'B1',
    context: { sourceType: 'grammar_question', sourceId: 'internal-id', title: 'a'.repeat(121),
      excerpt: 'b'.repeat(1201), metadata: { privateId: 'internal-id' } },
  }, 'same-turn-retry');
});

test('Grammar weakness falls back from subtopic to topic only when the subtopic is missing', async () => {
  const id = 'ce72d1bb-e86b-4b4c-a8ff-bf18b2ed8a7b';
  const weakness = { weaknessType: 'GRAMMAR_TOPIC', weaknessKey: id, severity: 0.5, sampleCount: 3 };
  const calls: string[] = [];
  const route = await resolveWeaknessAction(clientFor((path) => {
    calls.push(path);
    if (path.includes('/subtopic/')) throw new ApiError({ kind: 'notFound' });
    return { title: 'Past simple', questionCount: 3 };
  }), weakness);
  assert.deepEqual(calls, [`/api/v1/grammar/catalogs/subtopic/${id}`, `/api/v1/grammar/catalogs/topic/${id}`]);
  assert.ok(route && typeof route === 'object');
  assert.equal(route.pathname, APP_ROUTES.grammar.session);
  assert.equal(route.params?.catalogId, id);
  await assert.rejects(resolveWeaknessAction(clientFor((path) => {
    assert.match(path, /\/subtopic\//);
    return { locked: true, lockReason: 'FEATURE_GRANT_REQUIRED', requiredFeatureKey: 'practice.grammar' };
  }), weakness), { kind: 'forbidden', featureKey: 'practice.grammar' });
});

test('TOEIC weakness selects the requested part or playable parts of its section', async () => {
  const id = 'ce72d1bb-e86b-4b4c-a8ff-bf18b2ed8a7b';
  const calls: string[] = [];
  const request = clientFor((path) => {
    calls.push(path);
    if (path.includes('page=0')) return { hasMore: true, items: [{ locked: true }] };
    if (path.includes('page=1')) return { items: [{ id, parts: [] }] };
    assert.ok(path.endsWith(`/${id}`));
    return { id, title: 'Practice test', parts: [
      { part: 1, section: 'LISTENING', questionCount: 4 },
      { part: 5, section: 'READING', questionCount: 6 },
      { part: 6, section: 'READING', questionCount: 0 },
      { part: 7, section: 'READING', questionCount: 1 },
    ] };
  });
  for (const [weaknessType, weaknessKey, parts] of [
    ['TOEIC_PART', '5', '[5]'], ['TOEIC_SECTION', 'READING', '[5,7]'],
  ] as const) {
    const route = await resolveWeaknessAction(request, { weaknessType, weaknessKey, severity: 0.5, sampleCount: 3 });
    assert.ok(route && typeof route === 'object');
    assert.equal(route.pathname, APP_ROUTES.toeic.session);
    assert.equal(route.params?.parts, parts);
  }
  assert.equal(calls.length, 6);
});

test('dictionary Tutor follows the chosen language and the visible deep-linked meaning', () => {
  const second = { ...viSense, id: 'second', translationVi: 'đi' };
  const term = entry({ senses: [enSense, viSense, second] });
  assert.equal(dictionaryExcerpt(senseGroups(term, 'en-vi'), 'en-vi', second.id), 'đi');
  assert.equal(dictionaryExcerpt(senseGroups(term, 'en-vi'), 'en-vi', enSense.id), 'di chuyển');
  assert.equal(dictionaryExcerpt(senseGroups(term, 'en-en'), 'en-en', second.id), 'To move.');
  assert.equal(dictionaryExcerpt([], 'en-vi'), undefined);
});

test('review prompts include the answer key and choices without sending the learner selection or item ID', async () => {
  const feedback = {
    id: 'question-id', itemId: 'internal-id', part: 5, number: 101, groupId: null, gapNumber: null,
    answer: 'private-choice', correctAnswer: 'B', correct: false, explanationVi: 'Chia động từ.', translationVi: null,
    content: {
      title: 'She ___ home.', kind: 'quiz', options: [{ key: 'A', text: 'go' }, { key: 'B', text: 'goes' }],
      correctOption: 'B', difficultyLevel: 1, explanationVi: null, translationVi: null,
      answerTranslationVi: null, vocabularyNote: null, transcriptEn: 'She goes home.', media: [],
    },
  } satisfies AssessmentFeedback;
  for (const context of [buildGrammarAskAiContext(feedback), buildToeicAskAiContext(feedback, undefined, 'Part 5')]) {
    await askTutor(clientFor((_path, init) => {
      const body = String(init?.body);
      assert.doesNotMatch(body, /private-choice|internal-id/);
      assert.match(JSON.parse(body).context.excerpt, /A go \| ✓ B goes\nShe goes home\./);
      return { answer: 'OK' };
    }), { question: 'Why?', context }, 'question');
  }
  const reading = buildToeicAskAiContext({ ...feedback, number: 134, part: 6 }, {
    id: 'internal-id', part: 6, media: [],
    documents: ['<p>' + 'Intro. '.repeat(150) + '</p><p>They (134) &amp; leave.</p>' +
      '<script>private-choice</script><img src="internal-id">'],
  }, 'Part 6');
  assert.match(reading.excerpt!, /They \(134\) & leave/);
  assert.doesNotMatch(reading.excerpt!, /private-choice|internal-id|<p>/);
});
