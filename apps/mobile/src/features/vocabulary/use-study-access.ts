import { useEntitlements } from '@/features/entitlement/use-entitlements';

export function useStudyAccess(
  value?: { accessMode: string; requiredFeatureKey: string | null },
  options?: { subscribed?: boolean },
) {
  const access = useEntitlements(options);
  const protectedContent = value?.accessMode === 'FEATURE';
  const feature = value?.requiredFeatureKey ? access.getFeature(value.requiredFeatureKey) : undefined;
  return { ...access, feature, blocked: Boolean(protectedContent && (access.isLoading || access.isError || !feature?.granted)) };
}
