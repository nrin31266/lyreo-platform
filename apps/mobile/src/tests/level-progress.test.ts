import assert from 'node:assert/strict';
import test from 'node:test';
import { buildLevelRoadmap, levelProgress } from '@/features/progress/level-progress';

// Same first two steps as Core LevelProgressionTest's custom reward policy.
const second = {
  level: 2, maxLevel: 99, maxLevelReached: false, nextMilestoneLevel: 5,
  xp: 100, xpIntoCurrentLevel: 0, xpToNextLevel: 129, xpPerLevel: 129,
};

test('a newly reached level starts empty even with substantial lifetime XP', () => {
  assert.deepEqual(levelProgress(second), {
    kind: 'next', level: 2, nextLevel: 3, earned: 0, required: 129, remaining: 129, percent: 0,
  });
});

test('uses earned plus remaining XP for this step, not total XP or the next diamond milestone', () => {
  const progress = levelProgress({ ...second, xp: 145, xpIntoCurrentLevel: 45, xpToNextLevel: 84 });
  assert.deepEqual(progress, {
    kind: 'next', level: 2, nextLevel: 3, earned: 45, required: 129, remaining: 84, percent: 35,
  });
  assert.equal(levelProgress({ ...second, xp: 1099, xpIntoCurrentLevel: 999,
    xpToNextLevel: 1, xpPerLevel: 1000 })?.percent, 99);
});

test('respects a configured cap below 99 while total XP keeps growing', () => {
  const capped = { ...second, level: 7, maxLevel: 7, maxLevelReached: true, xp: 9000, xpPerLevel: 0, xpToNextLevel: 0 };
  assert.deepEqual(levelProgress(capped), { kind: 'max', level: 7, percent: 100 });
  assert.deepEqual(levelProgress({ ...capped, xp: 9999 }), levelProgress(capped));
});

test('does not invent a progress bar for incomplete, invalid, or conflicting fields', () => {
  assert.equal(levelProgress(null), null);
  assert.equal(levelProgress({ level: 7, xp: 900 }), null);
  for (const patch of [
    { level: 0 }, { level: 100 }, { maxLevel: 2 }, { maxLevelReached: true },
    { xpToNextLevel: 0, xpPerLevel: 0 }, { xpToNextLevel: -1 }, { xpIntoCurrentLevel: NaN },
    { xpToNextLevel: 1.5 }, { xpIntoCurrentLevel: Number.MAX_SAFE_INTEGER },
    { xpPerLevel: 100 }, { xp: 10, xpIntoCurrentLevel: 45, xpToNextLevel: 84 },
  ]) assert.equal(levelProgress({ ...second, ...patch }), null);
});

test('builds level roadmap matching LevelProgression XP curve and milestone diamond bonuses', () => {
  const roadmap = buildLevelRoadmap({
    level: 3,
    maxLevel: 10,
    baseXp: 100,
    xpGrowthPerLevel: 15,
    xpLevelMultiplier: 1.02,
    milestoneInterval: 5,
    milestoneDiamondBase: 15,
    milestoneDiamondGrowth: 10,
  });
  assert.equal(roadmap.length, 10);
  assert.deepEqual(roadmap[0], {
    level: 1,
    totalXp: 0,
    stepXp: 100,
    milestoneDiamonds: 0,
    status: 'reached',
  });
  assert.deepEqual(roadmap[1], {
    level: 2,
    totalXp: 100,
    stepXp: 117,
    milestoneDiamonds: 0,
    status: 'reached',
  });
  assert.equal(roadmap[2].status, 'current');
  assert.equal(roadmap[4].milestoneDiamonds, 15);
  assert.equal(roadmap[9].milestoneDiamonds, 25);
  assert.equal(roadmap[9].stepXp, 0);
});
