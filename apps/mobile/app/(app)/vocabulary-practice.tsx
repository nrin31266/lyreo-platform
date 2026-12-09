import { useRef } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { VocabularyPracticeScreen } from '@/features/vocabulary/vocabulary-practice-screen';
import { parsePracticeLaunch, type PracticeLaunch } from '@/navigation/vocabulary-practice-route';

function buildLaunchKey(launch: PracticeLaunch | null): string {
  if (!launch) return 'invalid';
  if (launch.kind === 'RESUME') {
    return `resume:${launch.sessionId}:${launch.unitId ?? ''}`;
  }
  const { input } = launch;
  const modes = input.modes ? [...input.modes].sort().join(',') : '';
  const entryIds = input.entryIds ? input.entryIds.join(',') : '';
  return `create:${input.scope.type}:${input.scope.id}:${input.mode}:${modes}:${input.limit}:${entryIds}:${input.autoStart ? 'auto' : 'setup'}`;
}

export default function VocabularyPracticeRoute() {
  const params = useLocalSearchParams();
  const parsed = parsePracticeLaunch(params);
  const key = buildLaunchKey(parsed);
  const stableLaunchRef = useRef<{ key: string; launch: PracticeLaunch | null } | null>(null);
  if (!stableLaunchRef.current || stableLaunchRef.current.key !== key) {
    stableLaunchRef.current = { key, launch: parsed };
  }
  return <VocabularyPracticeScreen key={key} launch={stableLaunchRef.current.launch} />;
}
