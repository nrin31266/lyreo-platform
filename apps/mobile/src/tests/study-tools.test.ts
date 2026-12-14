import assert from 'node:assert/strict';
import test from 'node:test';
import {
  defaultPosition, dockBounds, edgeFill, handleSize, isStudyToolsRoute, menuFrame,
  railWidth, readPosition, shiftPosition, snapPosition, studyToolsPlacement,
} from '@/features/chat/study-tools';
import { visibleTutorContext } from '@/features/chat/tutor-api';

test('tools are opt-in on signed-in browsing routes, including both index shapes', () => {
  for (const route of ['(tabs)', '(tabs)/index', '(tabs)/learn', '(tabs)/vocabulary', '(tabs)/practice',
    'lessons', 'lessons/[lessonId]/index', 'grammar-catalog', 'vocabulary-entry', 'curriculum/[pathId]']) {
    assert.equal(isStudyToolsRoute(['(app)', ...route.split('/')]), true, route);
  }
  for (const route of ['sign-in', 'register', 'auth/callback', '(tabs)/learn', '(app)/onboarding', '(app)/settings', '(app)/progress',
    '(app)/toeic-session', '(app)/toeic-test', '(app)/grammar-session', '(app)/vocabulary-guess',
    '(app)/vocabulary-practice', '(app)/vocabulary-due', '(app)/vocabulary-flashcards', '(app)/lessons/[lessonId]/activities/[activityId]',
    '(app)/lexicon', '(app)/lexicon-entry', '(app)/tutor', '(app)/tutor/[conversationId]',
    '(app)/(tabs)/practice/quiz', '(app)/future-activity']) {
    assert.equal(isStudyToolsRoute(route.split('/')), false, route);
  }
});

test('only the curriculum catalog uses the fixed tool row, never study or unknown screens', () => {
  for (const screen of ['curriculum', 'curriculum/index']) {
    assert.equal(studyToolsPlacement(['(app)', ...screen.split('/')]), 'header');
  }
  for (const screen of ['curriculum/[pathId]', '(tabs)', '(tabs)/index', '(tabs)/learn', 'lessons']) {
    assert.equal(studyToolsPlacement(['(app)', ...screen.split('/')]), 'dock');
  }
  for (const route of ['curriculum', '(app)/curriculum/[pathId]/study', '(app)/toeic-session']) {
    assert.equal(studyToolsPlacement(route.split('/')), null);
  }
});

test('drag targets keep room for cutouts, top actions and bottom tabs while sitting flush to safe edges', () => {
  for (const [width, height] of [[320, 640], [844, 390], [1024, 768]]) {
    const bounds = dockBounds(width, height, { left: 15, right: 22, top: 47, bottom: 34 }, 112);
    assert.ok(bounds);
    assert.equal(bounds.left, 15);
    assert.equal(bounds.right + handleSize, width - 22);
    assert.ok(bounds.top >= 47 + 64 && bounds.bottom + handleSize <= height - 112 - 16);
    assert.deepEqual(snapPosition(-300, -400, bounds), { side: 'left', fraction: 0 });
    assert.deepEqual(snapPosition(width, 3 * height, bounds), { side: 'right', fraction: 1 });
    const middle = snapPosition(width, (bounds.top + bounds.bottom) / 2, bounds);
    assert.equal(middle.fraction, 0.5);
  }
  assert.equal(dockBounds(190, 420, { left: 0, right: 0, top: 0, bottom: 0 }, 60), null);
  assert.equal(dockBounds(420, 160, { left: 0, right: 0, top: 0, bottom: 0 }, 60), null);
});

test('closed tabs bridge cutout insets while expanded rail stays rounded near the docked edge on resize', () => {
  for (const [width, height, left, right] of [[320, 640, 0, 0], [390, 844, 0, 0], [844, 390, 47, 0], [844, 390, 0, 47]]) {
    const bounds = dockBounds(width, height, { top: 30, bottom: 24, left, right }, 96);
    assert.ok(bounds);
    assert.equal(handleSize, 44);
    assert.deepEqual(edgeFill(bounds, 'left'), left > 0 ? { left: 0, width: left + 2 } : null);
    assert.deepEqual(edgeFill(bounds, 'right'), right > 0 ? { right: 0, width: right + 2 } : null);
    for (const side of ['left', 'right'] as const) {
      const target: number = bounds[side];
      assert.ok(target >= left && target + handleSize <= width - right);
      const inset = side === 'left' ? left : right;
      const expectedLeft = side === 'left'
        ? left + (inset > 0 ? 0 : 6)
        : width - right - railWidth - (inset > 0 ? 0 : 6);
      for (const fraction of [0, 0.66, 1]) {
        for (const height of [112, 480]) {
          const menu = menuFrame(bounds, { side, fraction }, height);
          assert.equal(menu.left, expectedLeft);
          assert.equal(menu.width, railWidth);
          assert.ok(menu.top >= bounds.top);
          assert.ok(menu.top + Math.min(menu.maxHeight, height) <= bounds.bottom + handleSize);
        }
      }
    }
  }
});

test('tap controls do not require a drag and stored preferences restore only side and vertical fraction', () => {
  const fromDevice = readPosition('{"side":"left","fraction":0.9,"metadata":"ignore"}');
  assert.deepEqual(fromDevice, { side: 'left', fraction: 0.9 });
  assert.deepEqual(shiftPosition(fromDevice, 'flip'), { side: 'right', fraction: 0.9 });
  assert.equal(shiftPosition(fromDevice, 'down').fraction, 1);
  assert.equal(shiftPosition({ side: 'right', fraction: 0.1 }, 'up').fraction, 0);
  for (const value of [null, 'null', 'x', '{}', '{"side":"left","fraction":1.4}', '{"side":"right","fraction":"0"}']) {
    assert.deepEqual(readPosition(value), defaultPosition);
  }
});

test('context preview matches allowed payload and never cuts a non-BMP character in half', () => {
  assert.deepEqual(visibleTutorContext({ sourceType: 'lexicon_entry', sourceId: 'private-id', metadata: { route: 'private' },
    title: '  word  ', excerpt: 'a'.repeat(1199) + '🍎extra' }), {
    sourceType: 'lexicon_entry', title: 'word', excerpt: 'a'.repeat(1199),
  });
  assert.equal(visibleTutorContext({ sourceType: 'general', metadata: { secret: 'private' } }), undefined);
});
