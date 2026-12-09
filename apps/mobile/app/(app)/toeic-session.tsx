import { useLocalSearchParams } from 'expo-router';
import { ToeicInvalidRoute } from '@/features/toeic/components/toeic-invalid-route';
import { ToeicSessionScreen } from '@/features/toeic/toeic-session-screen';
import { parseToeicSessionLaunch } from '@/navigation/toeic-route';

export default function ToeicSessionRoute() {
  const launch = parseToeicSessionLaunch(useLocalSearchParams());
  return launch ? <ToeicSessionScreen key={JSON.stringify(launch)} launch={launch} /> : <ToeicInvalidRoute />;
}
