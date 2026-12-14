import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { getRoutes } from 'expo-router/build/getRoutes';
import type { RouteNode } from 'expo-router/build/Route';
import requireContext from 'expo-router/build/testing-library/require-context-ponyfill';
import { buildToeicSessionRoute, parseToeicDetailParams, parseToeicSessionLaunch } from '@/navigation/toeic-route';
import { resolveRootRoute } from '@/navigation/root-route';
import {
  APP_ROUTES,
  buildLessonActivityRoute,
  buildLessonRoute,
  buildPersonalCreateRoute,
  buildPersonalProgressRoute,
  buildLexiconEntryRoute,
  buildLexiconSearchRoute,
  encodeCurriculumContext,
  parseCurriculumContext,
  type CurriculumContext,
} from '@/navigation/routes';
import {
  buildGrammarCatalogRoute,
  buildGrammarQuizRoute,
  parseGrammarCatalogParams,
  parseGrammarQuizLaunch,
} from '@/navigation/grammar-route';

function collectContextKeys(node: RouteNode | null): string[] {
  if (!node) return [];
  const keys = node.contextKey ? [node.contextKey] : [];
  for (const child of node.children ?? []) {
    keys.push(...collectContextKeys(child));
  }
  return keys;
}

test('Expo Router resolves the root path and registers the 5-tab authenticated routes and onboarding', () => {
  const appDirectory = fileURLToPath(new URL('../../app', import.meta.url));
  const routeTree = getRoutes(requireContext(appDirectory), {
    ignoreRequireErrors: true,
    skipGenerated: true,
  });

  const rootIndex = routeTree?.children.find((route) => route.route === 'index');
  assert.equal(rootIndex?.contextKey, './index.tsx');
  assert.equal(
    routeTree?.children.some((route) => route.route === '(app)/index'),
    false,
  );

  const contextKeys = new Set(collectContextKeys(routeTree));
  for (const expectedKey of [
    './(app)/(tabs)/index.tsx',
    './(app)/(tabs)/learn.tsx',
    './(app)/(tabs)/vocabulary.tsx',
    './(app)/(tabs)/practice.tsx',
    './(app)/(tabs)/notifications.tsx',
    './(app)/profile.tsx',
    './(app)/profile-edit.tsx',
    './(app)/profile-avatar.tsx',
    './(app)/plan.tsx',
    './(app)/onboarding.tsx',
    './(app)/lessons/index.tsx',
    './(app)/lessons/[lessonId]/index.tsx',
    './(app)/lessons/[lessonId]/activities/[activityId].tsx',
    './(app)/curriculum/index.tsx',
    './(app)/curriculum/[pathId].tsx',
    './(app)/lexicon.tsx',
    './(app)/lexicon-entry.tsx',
    './(app)/vocabulary-pack.tsx',
    './(app)/vocabulary-unit.tsx',
    './(app)/vocabulary-entry.tsx',
    './(app)/vocabulary-flashcards.tsx',
    './(app)/vocabulary-guess.tsx',
    './(app)/vocabulary-practice.tsx',
    './(app)/vocabulary-history.tsx',
    './(app)/vocabulary-collection.tsx',
    './(app)/vocabulary-due.tsx',
    './(app)/grammar-catalog.tsx',
    './(app)/grammar-session.tsx',
    './(app)/grammar-history.tsx',
    './(app)/toeic-collection.tsx',
    './(app)/toeic-test.tsx',
    './(app)/toeic-session.tsx',
    './(app)/toeic-history.tsx',
    './(app)/progress.tsx',
    './(app)/tutor/index.tsx',
    './(app)/tutor/[conversationId].tsx',
    './(app)/settings.tsx',
    './(app)/sources.tsx',
    './sign-in.tsx',
    './register.tsx',
    './auth/callback.tsx',
  ]) {
    assert.equal(contextKeys.has(expectedKey), true, `Expected route ${expectedKey} to exist`);
  }
});

test('MOB-07 can open Lexicon by headword without changing the five tabs', () => {
  assert.equal(Object.keys(APP_ROUTES.tabs).filter(key => key !== 'root').length, 5);
  assert.equal(buildLexiconSearchRoute('went').pathname, APP_ROUTES.lexicon.search);
  assert.deepEqual(buildLexiconEntryRoute({ headwordId: 'headword-id' }, { surface: 'went' }).params, {
    headwordId: 'headword-id', surface: 'went',
  });
  assert.deepEqual(buildLexiconEntryRoute({ entryId: 'entry-id' }).params, { entryId: 'entry-id' });
});

test('the root route handles every session state explicitly', () => {
  assert.deepEqual(resolveRootRoute('bootstrapping'), { screen: 'loading' });
  assert.deepEqual(resolveRootRoute('unauthenticated'), {
    screen: 'redirect',
    href: APP_ROUTES.signIn,
  });
  assert.deepEqual(resolveRootRoute('authenticated'), {
    screen: 'redirect',
    href: APP_ROUTES.tabs.home,
  });
});

test('APP_ROUTES and CurriculumContext helpers preserve route contracts', () => {
  assert.equal(APP_ROUTES.register, '/register');
  assert.equal(APP_ROUTES.onboarding, '/(app)/onboarding');
  assert.equal(APP_ROUTES.tabs.home, '/(app)/(tabs)');
  assert.equal(APP_ROUTES.tabs.learn, '/(app)/(tabs)/learn');
  assert.equal(APP_ROUTES.tabs.vocabulary, '/(app)/(tabs)/vocabulary');
  assert.equal(APP_ROUTES.tabs.practice, '/(app)/(tabs)/practice');
  assert.equal(APP_ROUTES.tabs.notifications, '/(app)/(tabs)/notifications');
  assert.equal(APP_ROUTES.lessons, '/(app)/lessons');
  assert.equal(APP_ROUTES.lessonsCreate, '/(app)/lessons/create');
  assert.equal(APP_ROUTES.lessonsPersonalProgress, '/(app)/lessons/personal/[lessonId]');
  assert.equal(APP_ROUTES.profile, '/(app)/profile');

  const personalCreate = buildPersonalCreateRoute('https://youtu.be/abcdefghijk');
  assert.equal(personalCreate.pathname, '/(app)/lessons/create');
  assert.equal(personalCreate.params.link, 'https://youtu.be/abcdefghijk');

  const personalProgress = buildPersonalProgressRoute('lesson-9');
  assert.equal(personalProgress.pathname, '/(app)/lessons/personal/[lessonId]');
  assert.equal(personalProgress.params.lessonId, 'lesson-9');

  const context: CurriculumContext = {
    pathId: 'path-1',
    itemId: 'item-2',
    sectionTitle: 'Daily dialogue',
    contentType: 'LESSON',
    config: { activityType: 'SHADOWING', sentenceIds: ['s-1', 's-2'] },
  };
  const encoded = encodeCurriculumContext(context);
  assert.deepEqual(parseCurriculumContext(encoded), context);
  assert.deepEqual(parseCurriculumContext([encoded]), context);
  assert.equal(parseCurriculumContext('not-json'), null);
  assert.equal(parseCurriculumContext(undefined), null);

  const route = buildLessonRoute({ lessonId: 'lesson-7', curriculumContext: context });
  assert.equal(route.pathname, '/(app)/lessons/[lessonId]');
  assert.equal(route.params.lessonId, 'lesson-7');
  assert.deepEqual(parseCurriculumContext(route.params.curriculumContext), context);

  const activityRoute = buildLessonActivityRoute({
    lessonId: 'lesson-7',
    activityId: 'activity-3',
    curriculumContext: context,
  });
  assert.equal(activityRoute.pathname, '/(app)/lessons/[lessonId]/activities/[activityId]');
  assert.equal(activityRoute.params.activityId, 'activity-3');
  assert.deepEqual(parseCurriculumContext(activityRoute.params.curriculumContext), context);
});

import {
  buildVocabularyCollectionRoute,
  buildVocabularyDueRoute,
  buildVocabularyHistoryRoute,
} from '@/navigation/routes';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  parsePracticeLaunch,
} from '@/navigation/vocabulary-practice-route';

test('vocabulary MOB-13 and MOB-14 route builders produce valid hrefs', () => {
  const unitId = '11111111-1111-4111-8111-111111111111';
  const entryId = '22222222-2222-4222-8222-222222222222';
  const colId = '33333333-3333-4333-8333-333333333333';

  assert.deepEqual(buildVocabularyCollectionRoute(colId), {
    pathname: APP_ROUTES.vocabulary.collection,
    params: { collectionId: colId },
  });
  assert.deepEqual(buildVocabularyDueRoute({ collectionId: colId, collectionName: 'My List' }), {
    pathname: APP_ROUTES.vocabulary.due,
    params: { collectionId: colId, collectionName: 'My List' },
  });
  assert.deepEqual(buildVocabularyHistoryRoute({ unitId }), {
    pathname: APP_ROUTES.vocabulary.history,
    params: { unitId },
  });

  const practiceRoute = buildVocabularyPracticeRoute({
    kind: 'CREATE',
    input: {
      scope: { type: 'UNIT', id: unitId },
      mode: 'MIXED',
      limit: 10,
      entryIds: [entryId],
      autoStart: true,
    },
  });
  assert.equal(practiceRoute.pathname, APP_ROUTES.vocabulary.practice);
  const parsed = parsePracticeLaunch(practiceRoute.params);
  assert.equal(parsed?.kind, 'CREATE');
  if (parsed?.kind === 'CREATE') {
    assert.deepEqual(parsed.input.entryIds, [entryId]);
    assert.equal(parsed.input.autoStart, true);
  }
  assert.equal(
    buildVocabularyModeRoute({ scope: { type: 'UNIT', id: unitId }, mode: 'LISTEN_WRITE', limit: 8 }).pathname,
    APP_ROUTES.vocabulary.practice,
  );
  assert.equal(
    buildVocabularyModeRoute({ scope: { type: 'UNIT', id: unitId }, mode: 'GUESS_WORD', limit: 8 }).pathname,
    APP_ROUTES.vocabulary.guess,
  );
});

test('grammar-route validates topic/subtopic/bank/difficulty and rejects invalid combinations', () => {
  const topicId = '11111111-1111-4111-8111-111111111111';
  const sub1 = '22222222-2222-4222-8222-222222222222';
  const sub2 = '33333333-3333-4333-8333-333333333333';
  const pathId = '44444444-4444-4444-8444-444444444444';
  const itemId = '55555555-5555-4555-8555-555555555555';

  const catRoute = buildGrammarCatalogRoute({ kind: 'topic', catalogId: topicId });
  assert.equal(catRoute.pathname, APP_ROUTES.grammar.catalog);
  assert.deepEqual(parseGrammarCatalogParams(catRoute.params), {
    kind: 'topic',
    catalogId: topicId,
  });

  const diffCat = buildGrammarCatalogRoute({ kind: 'difficulty', level: 3 });
  assert.deepEqual(parseGrammarCatalogParams(diffCat.params), {
    kind: 'difficulty',
    level: 3,
  });
  assert.equal(parseGrammarCatalogParams({ kind: 'difficulty', level: '6' }), null);

  const curriculumContext: CurriculumContext = {
    pathId,
    itemId,
    sectionTitle: 'Tenses',
    contentType: 'GRAMMAR_PRACTICE',
    config: { subtopicIds: [sub1, sub2], questionCount: 15 },
  };
  const quizRoute = buildGrammarQuizRoute({
    kind: 'CREATE',
    catalogKind: 'topic',
    catalogId: topicId,
    limit: 15,
    subtopicIds: [sub1, sub2],
    curriculumContext,
  });
  assert.equal(quizRoute.pathname, APP_ROUTES.grammar.session);
  const parsed = parseGrammarQuizLaunch(quizRoute.params);
  assert.equal(parsed?.kind, 'CREATE');
  if (parsed?.kind === 'CREATE') {
    assert.deepEqual(parsed.subtopicIds, [sub1, sub2]);
    assert.equal(parsed.limit, 15);
  }

  // Bank catalogs must reject subtopicIds.
  assert.equal(
    parseGrammarQuizLaunch({
      kind: 'bank',
      catalogId: topicId,
      limit: '10',
      subtopicIds: JSON.stringify([sub1]),
    }),
    null,
  );
  // Limit > 50 or 0 must fail.
  assert.equal(
    parseGrammarQuizLaunch({ kind: 'topic', catalogId: topicId, limit: '51' }),
    null,
  );
  assert.equal(
    parseGrammarQuizLaunch({ kind: 'difficulty', level: '4', limit: '20', mode: 'STUDY' })?.kind,
    'CREATE_DIFFICULTY',
  );
  assert.equal(
    parseGrammarQuizLaunch({ kind: 'difficulty', level: '4', limit: '20', mode: 'BAD_MODE' }),
    null,
  );
});

test('TOEIC routes reject incompatible selectors and enforce the curriculum slice', () => {
  const id = '10000000-0000-4000-8000-000000000001';
  const context = { pathId: id, itemId: id, contentType: 'TOEIC_DRILL' as const, config: { parts: [3, 4], questionCount: 12 } };
  const route = buildToeicSessionRoute({ kind: 'CREATE_DRILL', testId: id, curriculumContext: context });
  assert.equal(route.pathname, APP_ROUTES.toeic.session);
  const drill = parseToeicSessionLaunch(route.params);
  assert.ok(drill?.kind === 'CREATE_DRILL');
  assert.deepEqual(drill.parts, [3, 4]);
  assert.equal(parseToeicSessionLaunch({ ...route.params, parts: '[3]' }), null);
  assert.equal(parseToeicSessionLaunch({ ...route.params, parts: '[3,4]', placementIds: JSON.stringify([id]) }), null);
  assert.equal(parseToeicSessionLaunch({ kind: 'CREATE_FULL_TEST', testId: id, parts: '[1]' }), null);
  assert.equal(parseToeicSessionLaunch({ kind: 'CREATE_DRILL', testId: id, parts: '[3,3]' }), null);
  assert.equal(parseToeicDetailParams({ testId: id, curriculumContext: JSON.stringify({ ...context, contentType: 'LESSON' }) }), null);
  assert.equal(parseToeicSessionLaunch({ sessionId: id, timedMinutes: '20' }), null);
});
