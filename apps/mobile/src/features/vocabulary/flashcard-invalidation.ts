import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '@/api/query-keys';

export function invalidateFlashcardProgress(client: QueryClient, packId: string, unitId?: string | null) {
  return Promise.all([
    queryKeys.vocabulary.packs(), queryKeys.vocabulary.pack(packId), queryKeys.vocabulary.units(packId),
    ...(unitId ? [queryKeys.vocabulary.unit(unitId)] : []), queryKeys.vocabulary.flashcards(),
    queryKeys.gamification.summary(), queryKeys.gamification.missions(), queryKeys.gamification.achievements(),
    queryKeys.gamification.ledger().slice(0, 2), queryKeys.analytics.overview(),
  ].map(queryKey => client.invalidateQueries({ queryKey })));
}
