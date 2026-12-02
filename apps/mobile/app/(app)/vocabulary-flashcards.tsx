import { useLocalSearchParams } from 'expo-router';
import { VocabularyFlashcardsScreen } from '@/features/vocabulary/vocabulary-flashcards-screen';
import { parseVocabularyId } from '@/navigation/routes';
export default function VocabularyFlashcardsRoute() {
  const params = useLocalSearchParams<{ packId?: string | string[]; unitId?: string | string[]; scope?: string; limit?: string }>();
  const limit = Number(params.limit);
  const packId = parseVocabularyId(params.packId), unitId = parseVocabularyId(params.unitId);
  const scope = params.scope === 'ALL' ? 'ALL' : 'DUE_AND_NEW', boundedLimit = Number.isInteger(limit) && limit >= 1 && limit <= 200 ? limit : 30;
  // A new launch context must not reuse a previous scope, queue or entitlement context.
  return <VocabularyFlashcardsScreen key={`${packId}:${unitId}:${scope}:${boundedLimit}`} packId={packId} unitId={unitId} initialScope={scope} initialLimit={boundedLimit} />;
}
