import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { useApiClient } from '@/api/api-provider';
import { resolveCurriculumLaunch, type CurriculumLaunchTarget } from './curriculum-launcher';

export function useCurriculumLauncher() {
  const client = useApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const launching = useRef(false);
  const query = useMutation({
    mutationFn: (target: CurriculumLaunchTarget) => resolveCurriculumLaunch(client, cache, target),
  });

  async function launch(target: CurriculumLaunchTarget, navigation: 'push' | 'replace' = 'push') {
    if (launching.current) return;
    launching.current = true;
    try {
      const route = await query.mutateAsync(target);
      if (navigation === 'replace') router.replace(route);
      else router.push(route);
    } catch {
      // The caller renders the mutation error alongside the action.
    } finally {
      launching.current = false;
    }
  }

  return { launch, pending: query.isPending, error: query.error, reset: query.reset };
}
