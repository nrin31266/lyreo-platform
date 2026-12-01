import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { lexiconErrorKey, readableExamples, senseDefinition } from '../presentation';
import { buildLexiconSaveInput } from '../save-input';
import type { LexiconEntry, LexiconSense, ReadingMode } from '../types';
import { useRetryCooldown } from '../use-retry-cooldown';

export function LexiconSenseCard({ entry, sense, mode, number, highlighted, saved, onSaved }: {
  entry: LexiconEntry;
  sense: LexiconSense;
  mode: ReadingMode;
  number: number;
  highlighted: boolean;
  saved: boolean;
  onSaved: (senseId: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const [error, setError] = useState<unknown>(null);
  const [expanded, setExpanded] = useState(false);
  const cooldown = useRetryCooldown(error);
  const examples = readableExamples(sense);
  const { input, tooLong } = buildLexiconSaveInput(entry, sense);
  const source = sense.sourceContext.source;
  return (
    <View className={`gap-2 border-t border-border py-3 ${highlighted ? 'rounded-md bg-primary-subtle px-2' : ''}`}>
      <Text selectable className="text-base leading-6">
        <Text className="font-bold text-primary">{number}. </Text>
        <Text selectable className="text-base leading-6">{senseDefinition(sense, mode)}</Text>
      </Text>
      {sense.matchedQualifier ? <Text variant="caption">{sense.matchedQualifier}</Text> : null}
      {sense.tags.length ? <View className="flex-row flex-wrap gap-1.5">{sense.tags.map((tag, index) => <Badge key={`${tag}-${index}`} label={tag} tone="outline" />)}</View> : null}
      {examples.slice(0, expanded ? undefined : 2).map((example, index) => (
        <View key={index} className="gap-1 rounded-md bg-muted/50 px-3 py-2">
          <Text selectable>{example.text}</Text>
          {mode === 'en-vi' && example.translation ? <Text selectable variant="caption">{example.translation}</Text> : null}
        </View>
      ))}
      {examples.length > 2 ? <Button variant="ghost" size="sm" className="self-start" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}>{expanded ? t('lexicon.showLess') : t('lexicon.moreExamples', { count: examples.length - 2 })}</Button> : null}
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className="min-w-0 flex-1 gap-1">
          {typeof source === 'string' ? <Text variant="caption">{source}</Text> : null}
          {sense.translationStatus === 'VERIFIED' ? <Text variant="caption" className="text-success">{t('lexicon.verified')}</Text> : null}
        </View>
        <SaveWordButton
          key={`${sense.id}-${saved}`}
          item={input}
          saved={saved}
          disabled={tooLong || saved || cooldown > 0}
          variant="ghost"
          size="xs"
          className="min-h-12"
          onSaved={() => { setError(null); onSaved(sense.id); }}
          onError={setError}
        />
      </View>
      {tooLong ? <AlertBanner tone="warning" message={t('lexicon.saveTooLong')} /> : null}
      {error && !(error instanceof ApiError && error.status === 403) ? <AlertBanner tone="error" message={t(lexiconErrorKey(error, true))} /> : null}
      {cooldown > 0 ? <Text variant="caption">{t('lexicon.retryIn', { seconds: cooldown })}</Text> : null}
    </View>
  );
}
