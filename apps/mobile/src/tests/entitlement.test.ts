import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '../api/errors';
import {
  findFeatureAccess,
  formatResetAtUtc,
  resolveUpgradePrompt,
  type FeatureAccess,
  type LearnerEntitlementsResponse,
} from '../features/entitlement/entitlement-model';

test('resolveUpgradePrompt handles all 3 FeatureAccess lockReason values', () => {
  const unavailable: FeatureAccess = {
    featureKey: 'speaking.roleplay',
    granted: false,
    tier: 'FREE',
    limitType: 'GRANT',
    limit: null,
    used: null,
    remaining: null,
    resetAt: null,
    lockReason: 'FEATURE_UNAVAILABLE',
  };
  assert.deepEqual(resolveUpgradePrompt({ featureAccess: unavailable }), {
    reason: 'FEATURE_UNAVAILABLE',
    featureKey: 'speaking.roleplay',
  });

  const grantRequired: FeatureAccess = {
    featureKey: 'lesson.plus-lessons',
    granted: false,
    tier: 'FREE',
    limitType: 'GRANT',
    limit: null,
    used: null,
    remaining: null,
    resetAt: null,
    lockReason: 'FEATURE_GRANT_REQUIRED',
  };
  assert.deepEqual(resolveUpgradePrompt({ featureAccess: grantRequired }), {
    reason: 'FEATURE_GRANT_REQUIRED',
    featureKey: 'lesson.plus-lessons',
  });

  const quotaExceeded: FeatureAccess = {
    featureKey: 'speech.shadowing',
    granted: false,
    tier: 'FREE',
    limitType: 'PERIOD_USAGE',
    limit: 5,
    used: 5,
    remaining: 0,
    resetAt: '2026-11-26T00:00:00Z',
    lockReason: 'QUOTA_EXCEEDED',
  };
  const resolvedQuota = resolveUpgradePrompt({ featureAccess: quotaExceeded });
  assert.equal(resolvedQuota?.reason, 'QUOTA_EXCEEDED');
  assert.equal(resolvedQuota?.limit, 5);
  assert.equal(resolvedQuota?.used, 5);
  assert.equal(resolvedQuota?.remaining, 0);
  assert.equal(resolvedQuota?.resetAt, '2026-11-26T00:00:00Z');
  assert.ok(resolvedQuota?.formattedResetAtUtc?.includes('UTC'));
});

test('resolveUpgradePrompt handles all 3 HTTP 403 ApiError codes and derives used count', () => {
  const accessDenied = new ApiError({
    kind: 'forbidden',
    status: 403,
    code: 'ACCESS_DENIED',
  });
  assert.equal(resolveUpgradePrompt({ error: accessDenied })?.reason, 'ACCESS_DENIED');

  const entitlementRequired = new ApiError({
    kind: 'forbidden',
    status: 403,
    code: 'FEATURE_ENTITLEMENT_REQUIRED',
    featureKey: 'toeic.full-access',
  });
  assert.deepEqual(resolveUpgradePrompt({ error: entitlementRequired }), {
    reason: 'FEATURE_GRANT_REQUIRED',
    featureKey: 'toeic.full-access',
  });

  const quotaError = new ApiError({
    kind: 'forbidden',
    status: 403,
    code: 'QUOTA_EXCEEDED',
    featureKey: 'vocabulary.saved-cards',
    limitType: 'CAPACITY',
    limit: 100,
    remaining: 0,
    resetAt: '2026-11-27T00:00:00Z',
  });
  const resolved = resolveUpgradePrompt({ error: quotaError });
  assert.equal(resolved?.reason, 'QUOTA_EXCEEDED');
  assert.equal(resolved?.featureKey, 'vocabulary.saved-cards');
  assert.equal(resolved?.limitType, 'CAPACITY');
  assert.equal(resolved?.limit, 100);
  assert.equal(resolved?.used, 100);
  assert.equal(resolved?.remaining, 0);
  assert.ok(resolved?.formattedResetAtUtc?.endsWith('UTC'));
});

test('findFeatureAccess and formatResetAtUtc behave deterministically', () => {
  const snapshot: LearnerEntitlementsResponse = {
    learnerId: 'u-1',
    tier: 'PLUS',
    validUntil: '2027-01-01T00:00:00Z',
    entitlements: [
      {
        featureKey: 'chat.tutor',
        granted: true,
        tier: 'PLUS',
        limitType: 'PERIOD_USAGE',
        limit: 200,
        used: 3,
        remaining: 197,
        resetAt: '2026-11-26T00:00:00Z',
        lockReason: null,
      },
    ],
  };

  assert.equal(findFeatureAccess(snapshot, 'chat.tutor')?.remaining, 197);
  assert.equal(findFeatureAccess(snapshot, 'unknown.key'), undefined);
  assert.equal(formatResetAtUtc(null), undefined);
  assert.ok(formatResetAtUtc('2026-11-26T00:00:00Z')?.includes('00:00 UTC'));
});
