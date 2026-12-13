import type { ApiError } from '@/api/errors';

export type PlanTier = 'FREE' | 'PLUS';

export type FeatureLockReason =
  | 'FEATURE_UNAVAILABLE'
  | 'FEATURE_GRANT_REQUIRED'
  | 'QUOTA_EXCEEDED';

export type ForbiddenApiErrorCode =
  | 'ACCESS_DENIED'
  | 'FEATURE_ENTITLEMENT_REQUIRED'
  | 'QUOTA_EXCEEDED';

export type FeatureLimitType = 'GRANT' | 'CAPACITY' | 'PERIOD_USAGE' | string;

export type FeatureAccess = {
  featureKey: string;
  granted: boolean;
  tier: PlanTier | string;
  limitType: FeatureLimitType | null;
  limit: number | null;
  used: number | null;
  remaining: number | null;
  resetAt: string | null;
  lockReason: FeatureLockReason | null;
  policyVersion?: string | null;
};

export type LearnerEntitlementsResponse = {
  learnerId: string;
  tier: PlanTier | string;
  validUntil: string | null;
  entitlements: FeatureAccess[];
};

export type UpgradePromptResolution = {
  reason: FeatureLockReason | 'ACCESS_DENIED';
  featureKey?: string;
  limitType?: string;
  limit?: number;
  used?: number;
  remaining?: number;
  resetAt?: string;
  formattedResetAtUtc?: string;
};

const utcDateOptions: Intl.DateTimeFormatOptions = {
  timeZone: 'UTC',
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
};
const utcFormatter = new Intl.DateTimeFormat('en-US', utcDateOptions);

export function formatResetAtUtc(resetAt: string | null | undefined, locale?: string): string | undefined {
  if (!resetAt) return undefined;
  const parsed = new Date(resetAt);
  if (Number.isNaN(parsed.getTime())) return resetAt;
  const formatter = locale ? new Intl.DateTimeFormat(locale, utcDateOptions) : utcFormatter;
  return `${formatter.format(parsed)} UTC`;
}

export function findFeatureAccess(
  snapshot: LearnerEntitlementsResponse | undefined,
  featureKey: string,
): FeatureAccess | undefined {
  return snapshot?.entitlements.find((item) => item.featureKey === featureKey);
}

export function resolveUpgradePrompt(input: {
  featureAccess?: FeatureAccess | null;
  error?: ApiError | null;
}): UpgradePromptResolution | null {
  const { featureAccess, error } = input;

  if (error) {
    const featureKey = error.featureKey ?? featureAccess?.featureKey;
    if (error.code === 'QUOTA_EXCEEDED') {
      const limit = error.limit ?? featureAccess?.limit ?? undefined;
      const remaining = error.remaining ?? featureAccess?.remaining ?? undefined;
      const used = featureAccess?.used
        ?? (limit !== undefined && remaining !== undefined ? Math.max(0, limit - remaining) : undefined);
      const resetAt = error.resetAt ?? featureAccess?.resetAt ?? undefined;
      return {
        reason: 'QUOTA_EXCEEDED',
        featureKey,
        limitType: error.limitType ?? featureAccess?.limitType ?? undefined,
        limit,
        used,
        remaining,
        resetAt,
        formattedResetAtUtc: formatResetAtUtc(resetAt),
      };
    }

    if (error.code === 'FEATURE_ENTITLEMENT_REQUIRED') {
      return {
        reason: 'FEATURE_GRANT_REQUIRED',
        featureKey,
      };
    }

    if (error.code === 'ACCESS_DENIED' || error.status === 403 || error.kind === 'forbidden') {
      return {
        reason: 'ACCESS_DENIED',
        featureKey,
      };
    }
  }

  if (featureAccess && (!featureAccess.granted || featureAccess.lockReason)) {
    const reason: FeatureLockReason = featureAccess.lockReason ?? 'FEATURE_GRANT_REQUIRED';
    if (reason === 'QUOTA_EXCEEDED') {
      const limit = featureAccess.limit ?? undefined;
      const remaining = featureAccess.remaining ?? undefined;
      const used = featureAccess.used
        ?? (limit !== undefined && remaining !== undefined ? Math.max(0, limit - remaining) : undefined);
      const resetAt = featureAccess.resetAt ?? undefined;
      return {
        reason,
        featureKey: featureAccess.featureKey,
        limitType: featureAccess.limitType ?? undefined,
        limit,
        used,
        remaining,
        resetAt,
        formattedResetAtUtc: formatResetAtUtc(resetAt),
      };
    }

    return {
      reason,
      featureKey: featureAccess.featureKey,
    };
  }

  return null;
}
