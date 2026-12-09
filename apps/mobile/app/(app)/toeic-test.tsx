import { useLocalSearchParams } from 'expo-router';
import { ToeicCatalogDetailScreen } from '@/features/toeic/toeic-catalog-detail-screen';
import { ToeicInvalidRoute } from '@/features/toeic/components/toeic-invalid-route';
import { parseToeicDetailParams } from '@/navigation/toeic-route';

export default function ToeicTestRoute() {
  const route = parseToeicDetailParams(useLocalSearchParams());
  return route ? <ToeicCatalogDetailScreen route={route} /> : <ToeicInvalidRoute />;
}
