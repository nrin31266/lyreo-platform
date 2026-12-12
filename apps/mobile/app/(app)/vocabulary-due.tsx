import { useLocalSearchParams } from 'expo-router';
import { VocabularyDueScreen } from '@/features/vocabulary/vocabulary-due-screen';
import { parseVocabularyId } from '@/navigation/routes';

export default function VocabularyDueRoute() {
  const params = useLocalSearchParams<{
    collectionId?: string | string[]; collectionName?: string | string[]; focusCardId?: string | string[];
  }>();
  const collectionId = parseVocabularyId(params.collectionId);
  const focusCardId = parseVocabularyId(params.focusCardId);
  const collectionName = Array.isArray(params.collectionName)
    ? params.collectionName[0]
    : params.collectionName;

  return (
    <VocabularyDueScreen
      key={`${collectionId ?? 'all'}:${focusCardId ?? ''}`}
      collectionId={collectionId}
      collectionName={collectionName ?? null}
      focusCardId={focusCardId}
    />
  );
}
