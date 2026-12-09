import { useLocalSearchParams } from 'expo-router';
import { ToeicInvalidRoute } from '@/features/toeic/components/toeic-invalid-route';
import { ToeicCollectionScreen } from '@/features/toeic/toeic-collection-screen';
import { parseToeicCollectionParams } from '@/navigation/toeic-route';

export default function ToeicCollectionRouteScreen() {
  const route = parseToeicCollectionParams(useLocalSearchParams());
  return route ? <ToeicCollectionScreen route={route} /> : <ToeicInvalidRoute />;
}
