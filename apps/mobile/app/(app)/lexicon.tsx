import { useLocalSearchParams } from 'expo-router';
import { LexiconSearchScreen } from '@/features/lexicon/lexicon-search-screen';
import { firstRouteParam } from '@/features/lexicon/presentation';

export default function LexiconRoute() {
  const { q } = useLocalSearchParams<{ q?: string | string[] }>();
  return <LexiconSearchScreen initialQuery={firstRouteParam(q)} />;
}
