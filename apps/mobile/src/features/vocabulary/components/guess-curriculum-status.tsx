import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { AlertBanner } from '@/components/ui/alert-banner';
import type { CurriculumContext } from '@/navigation/routes';
import type { GuessSession } from '../practice-types';
import { readGuessCurriculumStatus } from '../guess-curriculum';

/** Bounded read-after-submit; does not mutate or infer Curriculum completion. */
export function GuessCurriculumStatus({ context, session }: { context: CurriculumContext; session: GuessSession }) {
  const { t } = useTranslation('mobile'), client = useApiClient();
  const [status, setStatus] = useState<'completed' | 'pending' | 'unavailable'>('pending');
  useFocusEffect(useCallback(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined, release: (() => void) | undefined;
    void (async () => {
      setStatus('pending');
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const value = await client.request(`/api/v1/curriculum/paths/${context.pathId}`, { signal: controller.signal });
          if (controller.signal.aborted) return;
          const result = readGuessCurriculumStatus(value, context, session);
          setStatus(result);
          if (result !== 'pending') return;
        } catch { if (!controller.signal.aborted) setStatus('unavailable'); return; }
        if (attempt < 2) await new Promise<void>(resolve => { release = resolve; timer = setTimeout(resolve, 500 * (attempt + 1)); });
        if (controller.signal.aborted) return;
      }
    })();
    return () => { controller.abort(); if (timer) clearTimeout(timer); release?.(); };
  }, [client, context, session.id]));
  return <AlertBanner tone={status === 'completed' ? 'success' : 'info'} message={t(`guessWord.curriculum.${status}`)} />;
}
