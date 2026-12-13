import { useLocalSearchParams, useRouter } from 'expo-router';
import { PracticeHubScreen } from '@/features/grammar/practice-hub-screen';

export default function PracticeTabScreen() {
  const { domain } = useLocalSearchParams<{ domain?: string }>();
  const router = useRouter();
  return <PracticeHubScreen selection={{
    domain: domain === 'toeic' ? 'toeic' : 'grammar',
    onChange: next => router.setParams({ domain: next }),
  }} />;
}
