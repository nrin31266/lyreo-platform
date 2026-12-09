import assert from 'node:assert/strict';
import test from 'node:test';
import { computeWallClockSnapshot, createToeicClock } from '../toeic-wall-clock';
import { view } from './toeic-fixtures';

const start = Date.parse('2026-12-09T00:00:00Z');
const expiry = start + 86_400_000;

test('120 minutes survives app restart and expires independently of the draft', () => {
  const clock = createToeicClock(view([], { createdAt: new Date(start).toISOString(), mode: 'FULL_TEST' }));
  assert.equal(computeWallClockSnapshot(clock, expiry, start).formatted, '120:00');
  const restored = JSON.parse(JSON.stringify(clock));
  assert.equal(computeWallClockSnapshot(restored, expiry, start + 30 * 60_000).formatted, '90:00');
  const timeUp = computeWallClockSnapshot(restored, expiry, start + 120 * 60_000);
  assert.equal(timeUp.formatted, '00:00');
  assert.equal(timeUp.isTimeUp, true);
  assert.equal(timeUp.isSessionExpired, false);
  assert.equal(computeWallClockSnapshot(restored, expiry, expiry).isSessionExpired, true);
  assert.equal(computeWallClockSnapshot(restored, expiry, expiry).isTimeUp, false);
});

test('honors pinned duration, clamps a timed drill, and keeps untimed drill elapsed time', () => {
  const session = view([], { createdAt: new Date(start).toISOString(), listeningDurationSeconds: 60, readingDurationSeconds: 120 });
  assert.equal(createToeicClock({ ...session, mode: 'FULL_TEST' }).totalDurationSeconds, 180);
  const timed = createToeicClock(session, 30);
  const clamped = computeWallClockSnapshot(timed, start + 60_000, start);
  assert.equal(clamped.formatted, '01:00');
  assert.equal(clamped.clampedBySessionExpiry, true);
  assert.equal(computeWallClockSnapshot(timed, start + 60_000, start + 60_000).isSessionExpired, true);
  const untimed = computeWallClockSnapshot(createToeicClock(session), expiry, start + 73_000);
  assert.equal(untimed.remainingMs, null);
  assert.equal(untimed.formatted, '01:13');
});
