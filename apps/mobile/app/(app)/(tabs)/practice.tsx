import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo } from 'react';
import { PracticeHubScreen } from '@/features/grammar/practice-hub-screen';

export default function PracticeTabScreen() {
  const { domain } = useLocalSearchParams<{ domain?: string }>();
  const router = useRouter();
  const onChange = useCallback(
    (next: 'grammar' | 'toeic') => router.setParams({ domain: next }),
    [router],
  );
  const selection = useMemo(
    () => ({
      domain: (domain === 'toeic' ? 'toeic' : 'grammar') as 'grammar' | 'toeic',
      onChange,
    }),
    [domain, onChange],
  );
  return <PracticeHubScreen selection={selection} />;
}
