import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { partOfSpeechLabel } from '@/components/study/study-badges';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { LexiconEntry, LexiconItem, LexiconSense, ReadingMode } from '../types';
import { LexiconSenseCard } from './lexicon-sense-card';
import { PronunciationDisclosure } from './pronunciation-disclosure';

export function LexiconSenseSection({ entry, item, senses, mode, defaultExpanded, highlightedSenseId, savedCards, onCardChange }: {
  entry: LexiconEntry;
  item: LexiconItem;
  senses: LexiconSense[];
  mode: ReadingMode;
  defaultExpanded: boolean;
  highlightedSenseId?: string;
  savedCards: ReadonlyMap<string, string | undefined>;
  onCardChange: (senseId: string, cardId: string | null) => void;
}) {
  const { t } = useTranslation('mobile');
  const highlightedIndex = senses.findIndex(sense => sense.id === highlightedSenseId);
  const initialLimit = Math.max(5, highlightedIndex + 1);
  const [limit, setLimit] = useState(initialLimit);
  const [expanded, setExpanded] = useState(defaultExpanded || highlightedIndex >= 0);
  const pos = partOfSpeechLabel(t, item.partOfSpeech, item.posTitle);
  return (
    <View className="rounded-xl border border-border/70 bg-surface px-3.5 py-1">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        className="min-h-12 flex-row items-center gap-2 py-2 active:opacity-70"
        onPress={() => setExpanded(value => !value)}
      >
        <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2">
          <Text className="shrink font-semibold text-primary">{pos}</Text>
          <Text variant="caption" className="shrink">
            {t('lexicon.meaningCount', { count: senses.length })}
            {item.etymologyNumber ? ` · ${t('lexicon.etymologyNumber', { number: item.etymologyNumber })}` : ''}
          </Text>
        </View>
        <Icon icon={expanded ? ChevronUp : ChevronDown} size="inline" tone="muted" />
      </Pressable>
      {expanded ? (
        <View className="gap-1 pb-2">
          {senses.slice(0, limit).map((sense, index) => (
            <LexiconSenseCard
              key={sense.id}
              entry={entry}
              sense={sense}
              mode={mode}
              number={index + 1}
              highlighted={sense.id === highlightedSenseId}
              saved={savedCards.has(sense.id)}
              cardId={savedCards.get(sense.id)}
              onCardChange={onCardChange}
            />
          ))}
          {limit < senses.length ? (
            <Button variant="ghost" size="sm" className="min-h-11 self-start px-1" onPress={() => setLimit(value => value + 5)}>
              {t('lexicon.moreMeanings', { count: senses.length - limit })}
            </Button>
          ) : null}
          {limit > initialLimit ? (
            <Button variant="ghost" size="sm" className="min-h-11 self-start px-1" onPress={() => setLimit(initialLimit)}>
              {t('lexicon.showLess')}
            </Button>
          ) : null}
          {item.etymologyText ? (
            <View className="pt-2">
              <PronunciationDisclosure title={t('lexicon.etymology')}>
                <Text selectable className="leading-5 text-muted-foreground">{item.etymologyText}</Text>
              </PronunciationDisclosure>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
