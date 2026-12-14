import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createStudyWindow, formatCompactStudyMinutes, formatCompactStudySeconds, localMidnight, measuredMinutes,
  type PracticeDay,
} from './study-window';

const noon = new Date(2026, 4, 15, 12).getTime();
const day = localMidnight(noon);
function measure() {
  const saved: PracticeDay[] = [];
  return { saved, ...createStudyWindow(batch => saved.push(batch)) };
}

test('visiting, leaving or idling after a single action adds nothing; a real fraction is not a missing day', () => {
  const { saved, observe, pause } = measure();
  pause();
  observe('answer', 0, noon, 0);
  observe('answer', 0, noon + 60_000, 60_000);
  pause();
  assert.deepEqual(saved, []);
  observe('answer', 0, noon + 65_000, 65_000);
  observe('answer', 0, noon + 68_000, 68_000);
  pause();
  assert.equal(measuredMinutes(saved[0], day), 0);
  assert.equal(measuredMinutes(saved[0], localMidnight(noon, 1)), null);
  for (const ms of [0, -1, Infinity, '1', 99_000_000]) assert.equal(measuredMinutes({ day, ms }, day), null);
  assert.equal(measuredMinutes({ day, ms: 119_999 }, day), 1);
});

test('active windows split on phone midnight, using the calendar rather than assuming 24h days', () => {
  const { saved, observe, pause } = measure();
  const midnight = new Date(2026, 4, 16).getTime();
  observe('answer', 0, midnight - 11_000, 0);
  observe('answer', 0, midnight + 12_000, 23_000);
  pause();
  assert.deepEqual(saved, [{ day, ms: 11_000 }, { day: midnight, ms: 12_000 }]);
  const dstStart = new Date(2026, 2, 8);
  assert.equal(localMidnight(dstStart.getTime(), 1), new Date(2026, 2, 9).getTime());
});

test('pause, clock adjustments, task suspension and changing evidence cannot create minutes', () => {
  const { saved, observe, pause } = measure();
  observe('answer', 0, noon, 0);
  observe('answer', 0, noon + 42_000, 100);
  observe('answer', 0, noon + 41_000, 200);
  pause();
  observe('answer', 0, noon + 42_000, 1_200);
  observe('play', 2_000, noon + 43_000, 2_200);
  observe('play', 2_000, noon + 44_000, 3_200);
  observe('play', 80_000, noon + 45_000, 4_200);
  observe('play', 2_000, noon + 46_000, 5_200);
  observe('play', 3_000, noon + 58_000, 17_200);
  pause();
  assert.deepEqual(saved, []);
});

test('only wall time between progressing media readings counts, cap unattended play, batch rather than write per tick', () => {
  const { saved, observe, pause } = measure();
  for (let t = 0; t <= 120_000; t += 125) observe('play', t * 2, noon + t, t);
  pause();
  assert.equal(saved.length, 6);
  assert.equal(saved.reduce((ms, b) => ms + b.ms, 0), 90_000);
  observe('record', 0, noon + 121_000, 121_000);
  observe('record', 1800, noon + 122_800, 122_800);
  pause();
  assert.deepEqual(saved.at(-1), { day, ms: 1800 });
});

test('compact study duration formats minutes and hours cleanly', () => {
  assert.equal(formatCompactStudyMinutes(null), '0m');
  assert.equal(formatCompactStudyMinutes(0), '0m');
  assert.equal(formatCompactStudyMinutes(45), '45m');
  assert.equal(formatCompactStudyMinutes(60), '1h');
  assert.equal(formatCompactStudyMinutes(63), '1h3m');
  assert.equal(formatCompactStudySeconds(3780), '1h3m');
});
