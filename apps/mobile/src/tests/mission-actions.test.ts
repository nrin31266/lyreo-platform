import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMissionClaimable, type Mission } from '@/features/progress/gamification-api';
import { groupMissions, missionAction } from '@/features/progress/mission-actions';
import { APP_ROUTES } from '@/navigation/routes';

const daily: Mission = {
  missionId: 'daily', title: 'Study', recurrence: 'DAILY', metric: 'LESSON_COMPLETED',
  progress: 1, target: 1, completed: true, claimed: false, xpReward: 7, diamondReward: 2,
  periodKey: '2026-12-13', periodEndsAt: '2026-12-14T00:00:00Z',
};
const midnight = Date.parse('2026-12-14T07:00:00+07:00');

test('mission windows close exactly at UTC midnight, including Monday, not local midnight', () => {
  for (const recurrence of ['DAILY', 'WEEKLY'] as const) {
    const row = { ...daily, recurrence };
    assert.equal(isMissionClaimable(row, midnight - 1), true);
    assert.equal(isMissionClaimable(row, midnight), false);
    assert.equal(isMissionClaimable({ ...row, periodEndsAt: null }, midnight), false);
    assert.equal(isMissionClaimable({ ...row, periodEndsAt: 'invalid' }, midnight), false);
  }
  assert.equal(isMissionClaimable({ ...daily, recurrence: 'ONE_TIME', periodEndsAt: null }, midnight), true);
  assert.equal(isMissionClaimable({ ...daily, claimed: true }, midnight - 1), false);
  assert.equal(isMissionClaimable({ ...daily, completed: false }, midnight - 1), false);
});

test('ready missions appear once before unfinished and claimed missions; expired rows are not actionable', () => {
  const rows = [
    { ...daily, missionId: 'old', periodEndsAt: '2026-12-12T00:00:00Z' },
    { ...daily, missionId: 'done', claimed: true },
    { ...daily, missionId: 'active', completed: false },
    daily,
  ];
  const { expired, groups } = groupMissions(rows, midnight - 1);
  assert.equal(expired, true);
  assert.deepEqual(groups.map(group => group.key), ['ready', 'DAILY', 'claimed']);
  assert.deepEqual(groups.flatMap(group => group.items.map(item => item.missionId)), ['daily', 'active', 'done']);
});

test('each real mission metric links to a known catalog, never directly to a made-up session', () => {
  assert.equal(missionAction('LESSON_COMPLETED')?.href, APP_ROUTES.tabs.learn);
  assert.deepEqual(missionAction('SHADOWING_SENTENCE')?.href, {
    pathname: APP_ROUTES.tabs.learn, params: { activity: 'SHADOWING' },
  });
  assert.equal(missionAction('VOCABULARY_REVIEW')?.href, APP_ROUTES.tabs.vocabulary);
  for (const [metric, domain] of [['TOEIC_DRILL_COMPLETED', 'toeic'], ['GRAMMAR_ANSWER', 'grammar']]) {
    assert.deepEqual(missionAction(metric)?.href, { pathname: APP_ROUTES.tabs.practice, params: { domain } });
  }
  assert.equal(missionAction('UNKNOWN'), null);
});
