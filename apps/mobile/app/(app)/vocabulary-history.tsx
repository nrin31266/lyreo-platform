import { useLocalSearchParams } from 'expo-router';
import { VocabularyHistoryScreen } from '@/features/vocabulary/vocabulary-history-screen';
import { parseVocabularyId } from '@/navigation/routes';

export default function VocabularyHistoryRoute() {
  const params = useLocalSearchParams<{ packId?: string | string[]; unitId?: string | string[] }>();
  const packId = parseVocabularyId(params.packId);
  const unitId = parseVocabularyId(params.unitId);
  return <VocabularyHistoryScreen packId={packId} unitId={unitId} />;
}
