import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import type { CurriculumItem, PathDetail } from '@/features/curriculum/curriculum-api';
import { nextItemInPath, resolveCurriculumLaunch } from '@/features/curriculum/curriculum-launcher';
import { parseGrammarQuizLaunch } from '@/navigation/grammar-route';
import { APP_ROUTES, parseCurriculumContext } from '@/navigation/routes';
import { parseToeicDetailParams, parseToeicSessionLaunch } from '@/navigation/toeic-route';
import { parseGuessLaunch } from '@/navigation/vocabulary-guess-route';
import { buildVocabularyModeRoute, parsePracticeLaunch } from '@/navigation/vocabulary-practice-route';

const ids = {
  path: '00000000-0000-4000-8000-000000000001',
  item: '00000000-0000-4000-8000-000000000002',
  content: '00000000-0000-4000-8000-000000000003',
  slice: '00000000-0000-4000-8000-000000000004',
  activity: '00000000-0000-4000-8000-000000000005',
};

function fixture(contentType: CurriculumItem['contentType'], config: CurriculumItem['config'] = {}): PathDetail {
  return {
    id: ids.path, name: 'Test path', level: 'A2', description: null, coverUrl: null, locked: false,
    requiredFeatureKey: null, enrollmentStatus: 'ACTIVE', completedRequiredItems: 0, totalRequiredItems: 1,
    sections: [{ id: ids.path, title: 'First section', items: [{
      id: ids.item, contentType, config, contentReferenceId: ids.content, contentTitle: 'Test content',
      progressStatus: 'UNLOCKED', required: true,
    }] }],
  };
}

async function launch(path: PathDetail, extras: (url: string) => unknown = () => {
  throw new Error('Unexpected content lookup');
}) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const client = {
    request: async (url: string) => url === `/api/v1/curriculum/paths/${ids.path}` ? path : extras(url),
  } as ApiClient;
  try {
    const href = await resolveCurriculumLaunch(client, cache, { pathId: ids.path, itemId: ids.item });
    assert.ok(typeof href === 'object' && href.params);
    return { pathname: href.pathname, params: href.params as Record<string, string> };
  } finally {
    cache.clear();
  }
}

test('launches each curriculum content type with the authored scope', async () => {
  const lesson = await launch(fixture('LESSON', { activityType: 'DICTATION', sentenceIds: [ids.slice] }), url => {
    assert.equal(url, `/api/v1/lessons/${ids.content}`);
    return { activities: [{ id: ids.activity, activityType: 'DICTATION', enabled: true }] };
  });
  assert.equal(lesson.params.activityId, ids.activity);
  assert.deepEqual(parseCurriculumContext(lesson.params.curriculumContext)?.config?.sentenceIds, [ids.slice]);

  const vocabulary = await launch(fixture('VOCABULARY_REVIEW', { entryIds: [ids.slice] }));
  const practice = parsePracticeLaunch(vocabulary.params);
  assert.equal(practice?.kind, 'CREATE');
  if (practice?.kind !== 'CREATE') throw new Error('Expected a Unit launch');
  assert.deepEqual(practice.input.scope, { type: 'UNIT', id: ids.content });
  assert.deepEqual(practice.input.entryIds, [ids.slice]);

  const grammar = await launch(fixture('GRAMMAR_PRACTICE', { subtopicIds: [ids.slice], questionCount: 5 }), url => {
    assert.equal(url, `/api/v1/grammar/catalogs/topic/${ids.content}`);
    return { id: ids.content, locked: false };
  });
  const quiz = parseGrammarQuizLaunch(grammar.params);
  assert.equal(quiz?.kind, 'CREATE');
  if (quiz?.kind !== 'CREATE') throw new Error('Expected a Grammar launch');
  assert.equal(quiz.limit, 5);
  assert.deepEqual(quiz.subtopicIds, [ids.slice]);

  const drill = await launch(fixture('TOEIC_DRILL', { parts: [3], questionCount: 6 }), url => {
    assert.equal(url, `/api/v1/toeic/catalog/${ids.content}`);
    return { title: 'Test drill', locked: false, parts: [{ part: 3, questionCount: 9 }] };
  });
  const toeic = parseToeicSessionLaunch(drill.params);
  assert.equal(toeic?.kind, 'CREATE_DRILL');
  if (toeic?.kind !== 'CREATE_DRILL') throw new Error('Expected a Drill launch');
  assert.deepEqual(toeic.parts, [3]);
  assert.equal(toeic.practiceStyle, 'DRILL');

  const full = await launch(fixture('TOEIC_TEST', { parts: [1, 2], questionCount: 200 }));
  assert.equal(full.pathname, APP_ROUTES.toeic.detail);
  assert.equal(parseToeicDetailParams(full.params)?.curriculumContext?.contentType, 'TOEIC_TEST');
});

test('blocks stale or locked curriculum items before opening content', async () => {
  const path = fixture('LESSON', { activityType: 'WATCH' });
  await assert.rejects(launch({ ...path, locked: true }), { kind: 'forbidden' });
  await assert.rejects(launch({ ...path, enrollmentStatus: null }), { kind: 'conflict' });
  path.sections[0].items[0].progressStatus = 'LOCKED';
  await assert.rejects(launch(path), { kind: 'conflict' });
  assert.equal(nextItemInPath(path), undefined);
});

test('continues the same path through the required item ahead of optional branches', () => {
  const path = fixture('LESSON');
  path.sections[0].items.unshift({
    ...path.sections[0].items[0], id: ids.slice, required: false, progressStatus: 'IN_PROGRESS',
  });
  assert.equal(nextItemInPath(path)?.id, ids.item);
  assert.equal(nextItemInPath({ ...path, enrollmentStatus: 'COMPLETED' }), undefined);
});

test('does not start a Drill that cannot satisfy the minimum target', async () => {
  await assert.rejects(launch(fixture('TOEIC_DRILL', { parts: [4], questionCount: 20 }),
    () => ({ title: 'Test drill', locked: false, parts: [{ part: 4, questionCount: 12 }] })),
  error => error instanceof ApiError && error.kind === 'conflict');
});

test('does not mistake a locked lesson inside a public path for missing content', async () => {
  await assert.rejects(launch(fixture('LESSON', { activityType: 'SHADOWING' }),
    () => ({ locked: true, requiredFeatureKey: 'speech.shadowing', activities: [] })),
  error => error instanceof ApiError && error.kind === 'forbidden' && error.featureKey === 'speech.shadowing');
});

test('checks the path identity before launching and never reopens completed items', async () => {
  await assert.rejects(launch({ ...fixture('LESSON'), id: ids.slice }), { kind: 'conflict' });
  const path = fixture('LESSON');
  path.sections[0].items[0].progressStatus = 'COMPLETED';
  await assert.rejects(launch(path), { kind: 'conflict' });
});

test('selects the active shadowing mode and preserves the assigned sentence slice', async () => {
  const lesson = await launch(fixture('LESSON', { activityType: 'SHADOWING', sentenceIds: [ids.slice] }), () => ({
    activities: [{ id: 'disabled', activityType: 'SHADOWING', enabled: false },
      { id: ids.activity, activityType: 'SHADOWING', enabled: true }],
  }));
  assert.equal(lesson.params.activityId, ids.activity);
  assert.deepEqual(parseCurriculumContext(lesson.params.curriculumContext)?.config,
    { activityType: 'SHADOWING', sentenceIds: [ids.slice] });
});

for (const mode of ['MIXED', 'GUESS_WORD'] as const) {
  test(`${mode} keeps a full path assignment but retries missed words independently`, () => {
    const target = [ids.slice, ids.activity];
    const base = {
      scope: { type: 'UNIT' as const, id: ids.content }, mode, limit: 1, autoStart: true,
      curriculumContext: { pathId: ids.path, itemId: ids.item, contentType: 'VOCABULARY_REVIEW' as const,
        config: { entryIds: target } },
    };
    const parse = mode === 'MIXED' ? parsePracticeLaunch : parseGuessLaunch;
    const retry = parse(buildVocabularyModeRoute({ ...base, entryIds: [ids.slice] }).params);
    assert.ok(retry?.kind === 'CREATE');
    assert.equal(retry.curriculumContext, undefined);
    assert.deepEqual(retry.input.entryIds, [ids.slice]);
    assert.equal(retry.input.limit, 1);
    const full = parse(buildVocabularyModeRoute(base).params);
    assert.ok(full?.kind === 'CREATE');
    assert.deepEqual(full.curriculumContext, base.curriculumContext);
    assert.deepEqual(full.input.entryIds, target);
    assert.equal(full.input.limit, 2);
    assert.throws(() => buildVocabularyModeRoute({ ...base, entryIds: [ids.path] }));
  });
}
