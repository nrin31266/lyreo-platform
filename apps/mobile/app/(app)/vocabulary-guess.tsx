import { useLocalSearchParams } from 'expo-router';
import { parseGuessLaunch } from '@/navigation/vocabulary-guess-route';
import { VocabularyGuessScreen } from '@/features/vocabulary/vocabulary-guess-screen';
import { StudyFailure, StudyFrame } from '@/features/vocabulary/components/study-shared';

export default function VocabularyGuessRoute() {
  const params = useLocalSearchParams();
  const launch = parseGuessLaunch(params);
  return launch ? <VocabularyGuessScreen key={JSON.stringify(launch)} launch={launch} /> : <StudyFrame><StudyFailure invalid error={null} onRetry={() => undefined} /></StudyFrame>;
}
