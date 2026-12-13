import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '@/api/errors';
import { hasLearnerRole } from '@/features/account/api';
import {
  buildOnboardingPayload,
  isValidToeicTargetScore,
  mapOnboardingFieldErrors,
  normalizeDailyMinutes,
  isValidDailyMinutes,
  parseOnboardingNumber,
  stepToeicTargetScore,
} from '@/features/onboarding/validation';

test('hasLearnerRole requires exact LEARNER role without ROLE_ prefix', () => {
  assert.equal(hasLearnerRole({ roles: ['LEARNER'] }), true);
  assert.equal(hasLearnerRole({ roles: ['ADMIN', 'LEARNER'] }), true);
  assert.equal(hasLearnerRole({ roles: ['ROLE_LEARNER'] }), false);
  assert.equal(hasLearnerRole({ roles: ['ADMIN'] }), false);
  assert.equal(hasLearnerRole({ roles: [] }), false);
  assert.equal(hasLearnerRole({ roles: undefined }), false);
  assert.equal(hasLearnerRole(null), false);
});

test('normalizeDailyMinutes rounds and clamps values strictly to [5, 240]', () => {
  assert.equal(normalizeDailyMinutes(2.4), 5);
  assert.equal(normalizeDailyMinutes(4.9), 5);
  assert.equal(normalizeDailyMinutes(15.4), 15);
  assert.equal(normalizeDailyMinutes(15.6), 16);
  assert.equal(normalizeDailyMinutes(240), 240);
  assert.equal(normalizeDailyMinutes(300), 240);
  assert.equal(normalizeDailyMinutes(Number.NaN), 15);
});

test('buildOnboardingPayload sends toeicTargetScore: null whenever goal is not TOEIC', () => {
  assert.deepEqual(
    buildOnboardingPayload({
      goal: 'WORK',
      currentLevel: 'B2',
      dailyMinutes: 19.6,
      toeicTargetScore: 750,
    }),
    {
      goal: 'WORK',
      currentLevel: 'B2',
      dailyMinutes: 20,
      toeicTargetScore: null,
    },
  );

  assert.deepEqual(
    buildOnboardingPayload({
      goal: 'TOEIC',
      currentLevel: 'B1',
      dailyMinutes: 30,
      toeicTargetScore: 750,
    }),
    {
      goal: 'TOEIC',
      currentLevel: 'B1',
      dailyMinutes: 30,
      toeicTargetScore: 750,
    },
  );
});

test('isValidToeicTargetScore and stepToeicTargetScore enforce 10..990 in increments of 5', () => {
  assert.equal(isValidToeicTargetScore(10), true);
  assert.equal(isValidToeicTargetScore(450), true);
  assert.equal(isValidToeicTargetScore(600), true);
  assert.equal(isValidToeicTargetScore(750), true);
  assert.equal(isValidToeicTargetScore(990), true);

  assert.equal(isValidToeicTargetScore(5), false);
  assert.equal(isValidToeicTargetScore(995), false);
  assert.equal(isValidToeicTargetScore(602), false);
  assert.equal(isValidToeicTargetScore(600.5), false);
  assert.equal(isValidToeicTargetScore(null), false);

  assert.equal(stepToeicTargetScore(10, -5), 10);
  assert.equal(stepToeicTargetScore(990, 5), 990);
  assert.equal(stepToeicTargetScore(600, 5), 605);
  assert.equal(stepToeicTargetScore(600, -5), 595);
});

test('mapOnboardingFieldErrors maps validation ApiError fieldErrors cleanly', () => {
  const err = new ApiError({
    kind: 'validation',
    status: 400,
    fieldErrors: [
      { field: 'toeicTargetScore', message: 'toeicTargetScore must be between 10 and 990 in increments of 5' },
      { field: 'dailyMinutes', message: 'dailyMinutes must be at least 5' },
      { field: 'ignoredField', message: 'ignored' },
    ],
  });
  assert.deepEqual(mapOnboardingFieldErrors(err), {
    toeicTargetScore: 'toeicTargetScore must be between 10 and 990 in increments of 5',
    dailyMinutes: 'dailyMinutes must be at least 5',
  });
  assert.deepEqual(mapOnboardingFieldErrors(new Error('network')), {});
});

test('onboarding validates the value the learner typed instead of silently transforming it', () => {
  for (const invalid of ['', '1.5', '-15', '1e2', '10m', '1 5', '1000']) {
    assert.equal(parseOnboardingNumber(invalid), null, invalid);
  }
  assert.equal(parseOnboardingNumber(' 15 '), 15);
  assert.equal(isValidDailyMinutes(5), true);
  assert.equal(isValidDailyMinutes(240), true);
  assert.equal(isValidDailyMinutes(241), false);
  assert.equal(isValidDailyMinutes(4), false);
  assert.equal(isValidDailyMinutes(15.5), false);
  assert.equal(stepToeicTargetScore(602, -5), 600);
  assert.equal(stepToeicTargetScore(602, 5), 605);
  assert.equal(stepToeicTargetScore(null, 5), 605);
});
