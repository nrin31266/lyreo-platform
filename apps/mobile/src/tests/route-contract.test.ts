import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { getRoutes } from 'expo-router/build/getRoutes';
import type { RouteNode } from 'expo-router/build/Route';
import requireContext from 'expo-router/build/testing-library/require-context-ponyfill';
import { resolveRootRoute } from '@/navigation/root-route';
import {
  APP_ROUTES,
  buildLessonActivityRoute,
  buildLessonRoute,
  buildLexiconEntryRoute,
  buildLexiconSearchRoute,
  encodeCurriculumContext,
  parseCurriculumContext,
  type CurriculumContext,
} from '@/navigation/routes';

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
    './(app)/(tabs)/profile.tsx',
    './(app)/onboarding.tsx',
    './(app)/lessons/index.tsx',
    './(app)/lessons/[lessonId]/index.tsx',
    './(app)/lessons/[lessonId]/activities/[activityId].tsx',
    './(app)/lexicon.tsx',
    './(app)/lexicon-entry.tsx',
    './(app)/vocabulary-pack.tsx',
    './(app)/vocabulary-unit.tsx',
    './(app)/vocabulary-entry.tsx',
    './(app)/vocabulary-flashcards.tsx',
    './(app)/notifications.tsx',
    './(app)/progress.tsx',
    './(app)/settings.tsx',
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
  assert.equal(APP_ROUTES.tabs.profile, '/(app)/(tabs)/profile');
  assert.equal(APP_ROUTES.lessons, '/(app)/lessons');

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
