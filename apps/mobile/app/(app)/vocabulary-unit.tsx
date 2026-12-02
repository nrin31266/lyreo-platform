import { useLocalSearchParams } from 'expo-router';
import { VocabularyUnitScreen } from '@/features/vocabulary/vocabulary-unit-screen';
import { parseVocabularyId } from '@/navigation/routes';
export default function VocabularyUnitRoute() {
  const params = useLocalSearchParams<{ unitId?: string | string[] }>();
  return <VocabularyUnitScreen unitId={parseVocabularyId(params.unitId)} />;
}
