import { useLocalSearchParams } from 'expo-router';
import { VocabularyPackScreen } from '@/features/vocabulary/vocabulary-pack-screen';
import { parseVocabularyId } from '@/navigation/routes';
export default function VocabularyPackRoute() {
  const params = useLocalSearchParams<{ packId?: string | string[] }>();
  return <VocabularyPackScreen packId={parseVocabularyId(params.packId)} />;
}
