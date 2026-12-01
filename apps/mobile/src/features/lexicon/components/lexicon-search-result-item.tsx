import { ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { LexiconSearchHit } from '../types';

export const LexiconSearchResultItem = memo(function LexiconSearchResultItem({ hit, onPress }: { hit: LexiconSearchHit; onPress: (hit: LexiconSearchHit) => void }) {
  const { t } = useTranslation('mobile');
  return (
    <Pressable className="min-h-12 flex-row items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2.5 active:bg-muted" accessibilityRole="button" accessibilityLabel={t('lexicon.openEntry', { word: hit.headword })} onPress={() => onPress(hit)}>
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text variant="h3" className="shrink">{hit.headword}</Text>
          <Badge tone="primary" label={t(`lexicon.types.${hit.entryType}`)} />
        </View>
        <Text variant="caption">{hit.partsOfSpeech.map(pos => t(`lexicon.pos.${pos}`, { defaultValue: pos })).join(' · ')}</Text>
        <Text variant="caption">
          {t(`lexicon.matches.${hit.matchType}`)}{' '}
          <Text variant="caption" className="font-bold text-primary">{hit.matchedText}</Text>
        </Text>
      </View>
      <Icon icon={ChevronRight} tone="muted" size={18} />
    </Pressable>
  );
});
