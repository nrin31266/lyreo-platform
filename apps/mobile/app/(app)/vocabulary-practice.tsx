import { useLocalSearchParams } from 'expo-router';
import { VocabularyPracticeScreen } from '@/features/vocabulary/vocabulary-practice-screen';
import { parsePracticeLaunch } from '@/navigation/vocabulary-practice-route';

export default function VocabularyPracticeRoute() {
  const params = useLocalSearchParams();
  const launch = parsePracticeLaunch(params);
  const key =
    launch?.kind === 'RESUME'
      ? `resume:${launch.sessionId}`
      : launch?.kind === 'CREATE'
        ? `create:${launch.input.scope.type}:${launch.input.scope.id}:${launch.input.mode}:${launch.input.limit}:${launch.input.autoStart ? 'auto' : 'setup'}`
        : 'invalid';
  return <VocabularyPracticeScreen key={key} launch={launch} />;
}
