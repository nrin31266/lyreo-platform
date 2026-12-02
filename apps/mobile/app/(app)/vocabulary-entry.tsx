import { useLocalSearchParams } from 'expo-router';
import { VocabularyEntryScreen } from '@/features/vocabulary/vocabulary-entry-screen';
import { parseVocabularyId } from '@/navigation/routes';
export default function VocabularyEntryRoute() {
  const params = useLocalSearchParams<{ unitId?: string | string[]; entryId?: string | string[] }>();
  return <VocabularyEntryScreen unitId={parseVocabularyId(params.unitId)} entryId={parseVocabularyId(params.entryId)} />;
}
