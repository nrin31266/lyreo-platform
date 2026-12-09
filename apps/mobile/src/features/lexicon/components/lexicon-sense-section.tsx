import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { partOfSpeechLabel } from '@/components/study/study-badges';
import { Accordion } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import type { LexiconEntry, LexiconItem, LexiconSense, ReadingMode } from '../types';
import { LexiconSenseCard } from './lexicon-sense-card';

export function LexiconSenseSection({ entry, item, senses, mode, defaultExpanded, highlightedSenseId, savedSenseIds, onSaved }: {
  entry: LexiconEntry;
  item: LexiconItem;
  senses: LexiconSense[];
  mode: ReadingMode;
  defaultExpanded: boolean;
  highlightedSenseId?: string;
  savedSenseIds: ReadonlySet<string>;
  onSaved: (senseId: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const highlightedIndex = senses.findIndex(sense => sense.id === highlightedSenseId);
  const initialLimit = Math.max(5, highlightedIndex + 1);
  const [limit, setLimit] = useState(initialLimit);
  const [expanded, setExpanded] = useState(defaultExpanded || highlightedIndex >= 0);
  const pos = partOfSpeechLabel(t, item.partOfSpeech, item.posTitle);
  return (
    <View className="overflow-hidden rounded-xl border border-border/70 bg-surface">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        className="min-h-12 flex-row items-center gap-3 bg-muted/40 px-3.5 py-3 active:opacity-80"
        onPress={() => setExpanded(value => !value)}
      >
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="h3" className="font-semibold text-primary">{pos}</Text>
          <Text variant="caption" className="text-muted-foreground">
            {t('lexicon.meaningCount', { count: senses.length })}
            {item.etymologyNumber ? ` · ${t('lexicon.etymologyNumber', { number: item.etymologyNumber })}` : ''}
          </Text>
        </View>
        <Icon icon={expanded ? ChevronUp : ChevronDown} size="inline" tone="muted" />
      </Pressable>
      {expanded ? (
        <View className="gap-1 px-3.5 pb-3 pt-1">
          {senses.slice(0, limit).map((sense, index) => (
            <LexiconSenseCard
              key={sense.id}
              entry={entry}
              sense={sense}
              mode={mode}
              number={index + 1}
              highlighted={sense.id === highlightedSenseId}
              saved={savedSenseIds.has(sense.id)}
              onSaved={onSaved}
            />
          ))}
          {limit < senses.length ? (
            <Button variant="outline" shape="pill" size="sm" className="mt-1 min-h-10" onPress={() => setLimit(value => value + 5)}>
              {t('lexicon.moreMeanings', { count: senses.length - limit })}
            </Button>
          ) : null}
          {limit > initialLimit ? (
            <Button variant="ghost" shape="pill" size="sm" className="min-h-10" onPress={() => setLimit(initialLimit)}>
              {t('lexicon.showLess')}
            </Button>
          ) : null}
          {item.etymologyText ? (
            <View className="pt-2">
              <Accordion title={t('lexicon.etymology')}>
                <Text selectable className="leading-5 text-muted-foreground">{item.etymologyText}</Text>
              </Accordion>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
