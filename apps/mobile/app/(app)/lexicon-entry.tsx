import { useLocalSearchParams } from 'expo-router';
import { LexiconEntryScreen } from '@/features/lexicon/lexicon-entry-screen';
import { firstRouteParam, parseLexiconTarget } from '@/features/lexicon/presentation';

export default function LexiconEntryRoute() {
  const params = useLocalSearchParams<{
    entryId?: string | string[];
    headwordId?: string | string[];
    senseId?: string | string[];
    surface?: string | string[];
  }>();
  return <LexiconEntryScreen target={parseLexiconTarget(params)} senseId={firstRouteParam(params.senseId)} surface={firstRouteParam(params.surface)} />;
}
