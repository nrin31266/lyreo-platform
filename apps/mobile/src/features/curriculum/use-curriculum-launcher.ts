import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { resolveCurriculumLaunch, type CurriculumLaunchTarget } from './curriculum-launcher';

export function useCurriculumLauncher() {
  const client = useApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const inFlight = useRef<CurriculumLaunchTarget | null>(null);
  const { mutateAsync, reset: resetMutation, isPending, error, variables } = useMutation({
    mutationFn: (target: CurriculumLaunchTarget) => resolveCurriculumLaunch(client, cache, target),
    onError: reason => {
      // The continue card may refer to an item removed or completed on another device.
      if (reason instanceof ApiError && (reason.kind === 'conflict' || reason.kind === 'notFound')) {
        void cache.invalidateQueries({ queryKey: queryKeys.curriculum.continueLearning() });
      }
    },
  });

  // Explicit return and navigation blur both retire slow lookups before the router can run.
  const reset = useCallback(() => {
    inFlight.current = null;
    resetMutation();
  }, [resetMutation]);
  useFocusEffect(useCallback(() => reset, [reset]));

  const launch = useCallback(async (target: CurriculumLaunchTarget, navigation: 'push' | 'replace' = 'push') => {
    if (inFlight.current) return;
    const request = { ...target };
    inFlight.current = request;
    try {
      const route = await mutateAsync(request);
      if (inFlight.current !== request) return;
      if (navigation === 'replace') router.replace(route);
      else router.push(route);
    } catch {
      // The caller renders the mutation error alongside the action.
    } finally {
      if (inFlight.current === request) inFlight.current = null;
    }
  }, [mutateAsync, router]);

  return {
    launch, pending: isPending, error, reset,
    pendingItemId: isPending ? variables?.itemId : undefined,
    errorItemId: error ? variables?.itemId : undefined,
  };
}
