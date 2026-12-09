import { ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { PartOfSpeechList } from '@/components/study/study-badges';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { LexiconSearchHit } from '../types';

export const LexiconSearchResultItem = memo(function LexiconSearchResultItem({ hit, onPress }: { hit: LexiconSearchHit; onPress: (hit: LexiconSearchHit) => void }) {
  const { t } = useTranslation('mobile');
  const showMatch = hit.matchedText.trim().toLowerCase() !== hit.headword.trim().toLowerCase();
  return (
    <Pressable className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border/70 bg-surface px-3.5 py-3 active:bg-muted/70" accessibilityRole="button" accessibilityLabel={t('lexicon.openEntry', { word: hit.headword })} onPress={() => onPress(hit)}>
      <View className="min-w-0 flex-1 gap-1.5">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text variant="h3" className="shrink font-semibold text-foreground">{hit.headword}</Text>
          <Badge tone="primary" label={t(`lexicon.types.${hit.entryType}`)} />
        </View>
        {hit.partsOfSpeech.length ? <PartOfSpeechList values={hit.partsOfSpeech} /> : null}
        {showMatch ? (
          <Text variant="caption" className="text-muted-foreground">
            {t(`lexicon.matches.${hit.matchType}`)}{' '}
            <Text variant="caption" className="font-semibold text-primary">{hit.matchedText}</Text>
          </Text>
        ) : null}
      </View>
      <Icon icon={ChevronRight} size="inline" tone="muted" />
    </Pressable>
  );
});
