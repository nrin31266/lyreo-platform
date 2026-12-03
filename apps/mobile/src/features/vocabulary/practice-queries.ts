import type { ApiClient } from '@/api/client';
import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/query-keys';
import { createPracticeApi } from './practice-api';
import type { GuessSession } from './practice-types';

// Read-only query. Commands remain in the coordinator and are never automatically retried by Query.
export function guessSessionQuery(client: ApiClient, sessionId: string) {
  return { queryKey: queryKeys.vocabulary.session(sessionId),
    queryFn: ({ signal }: { signal: AbortSignal }) => createPracticeApi(client).get(sessionId, signal),
    retry: false as const, staleTime: 0 };
}
export async function invalidatePracticeProgress(client: QueryClient, session: GuessSession) {
  if (session.status !== 'SUBMITTED') return;
  const units = new Set(session.questions.flatMap(q => q.unitId ? [q.unitId] : []));
  const keys: (readonly unknown[])[] = [
    queryKeys.vocabulary.packs(), queryKeys.vocabulary.pack(session.packId), queryKeys.vocabulary.units(session.packId),
    queryKeys.vocabulary.sessions(), queryKeys.vocabulary.session(session.id),
    ...[...units].map(id => queryKeys.vocabulary.unit(id)),
    queryKeys.curriculum.all(), queryKeys.gamification.all(), queryKeys.analytics.all(),
  ];
  await Promise.all(keys.map(queryKey => client.invalidateQueries({ queryKey })));
}
