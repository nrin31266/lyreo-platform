import { useQuery } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import {
  findFeatureAccess,
  formatResetAtUtc,
  resolveUpgradePrompt,
  type FeatureAccess,
  type FeatureLimitType,
  type FeatureLockReason,
  type ForbiddenApiErrorCode,
  type LearnerEntitlementsResponse,
  type PlanTier,
  type UpgradePromptResolution,
} from './entitlement-model';

export {
  findFeatureAccess,
  formatResetAtUtc,
  resolveUpgradePrompt,
  type FeatureAccess,
  type FeatureLimitType,
  type FeatureLockReason,
  type ForbiddenApiErrorCode,
  type LearnerEntitlementsResponse,
  type PlanTier,
  type UpgradePromptResolution,
};

export function useEntitlements({ subscribed = true, refetchOnReconnect = true }: {
  subscribed?: boolean;
  refetchOnReconnect?: boolean | 'always';
} = {}) {
  const client = useApiClient();

  const query = useQuery({
    subscribed,
    refetchOnReconnect,
    queryKey: queryKeys.entitlements.all(),
    queryFn: ({ signal }) =>
      client.request<LearnerEntitlementsResponse>('/api/v1/entitlements', { signal }),
  });

  const getFeature = useCallback(
    (featureKey: string) => findFeatureAccess(query.data, featureKey),
    [query.data],
  );

  const isGranted = useCallback(
    (featureKey: string) => getFeature(featureKey)?.granted ?? false,
    [getFeature],
  );

  return {
    entitlements: query.data,
    tier: query.data?.tier ?? 'FREE',
    validUntil: query.data?.validUntil ?? null,
    features: query.data?.entitlements ?? [],
    isPlus: query.data?.tier === 'PLUS',
    isLoading: query.isLoading,
    isPaused: query.isPaused,
    isFetching: query.isFetching,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
    getFeature,
    isGranted,
  };
}
