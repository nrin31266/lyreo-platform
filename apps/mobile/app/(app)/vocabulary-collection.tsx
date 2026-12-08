import { useLocalSearchParams } from 'expo-router';
import { VocabularyCollectionScreen } from '@/features/vocabulary/vocabulary-collection-screen';
import { parseVocabularyId } from '@/navigation/routes';

export default function VocabularyCollectionRoute() {
  const params = useLocalSearchParams<{ collectionId?: string | string[] }>();
  const collectionId = parseVocabularyId(params.collectionId);
  return <VocabularyCollectionScreen key={collectionId ?? 'invalid'} collectionId={collectionId} />;
}
