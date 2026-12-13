import { CheckCircle2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { cn } from '@/lib/utils';
import { lexiconErrorKey, readableExamples, senseDefinition } from '../presentation';
import { buildLexiconSaveInput } from '../save-input';
import type { LexiconEntry, LexiconSense, ReadingMode } from '../types';
import { useRetryCooldown } from '../use-retry-cooldown';

export function LexiconSenseCard({ entry, sense, mode, number, highlighted, saved, cardId, onCardChange }: {
  entry: LexiconEntry;
  sense: LexiconSense;
  mode: ReadingMode;
  number: number;
  highlighted: boolean;
  saved: boolean;
  cardId?: string;
  onCardChange: (senseId: string, cardId: string | null) => void;
}) {
  const { t } = useTranslation('mobile');
  const [error, setError] = useState<unknown>(null);
  const [expanded, setExpanded] = useState(false);
  const cooldown = useRetryCooldown(error);
  const examples = readableExamples(sense);
  const { input, tooLong } = buildLexiconSaveInput(entry, sense);
  return (
    <View
      className={cn(
        'gap-1.5 pb-2',
        number > 1 && 'border-t border-border/60 pt-1',
        highlighted && 'border-l-2 border-primary bg-primary-subtle/60 pl-2',
      )}
    >
      <View className="flex-row items-start gap-2">
        <Text numeric className="pt-3 text-sm font-semibold text-primary">{number}.</Text>
        <View className="min-w-0 flex-1 gap-1 pt-2.5">
          <Text selectable className="font-semibold">{senseDefinition(sense, mode)}</Text>
          {sense.matchedQualifier ? <Text variant="caption">{sense.matchedQualifier}</Text> : null}
          {sense.tags.length ? <Text variant="caption">{sense.tags.join(' · ')}</Text> : null}
        </View>
        <SaveWordButton
          item={input}
          saved={saved}
          cardId={cardId}
          controlled
          iconOnly
          disabled={tooLong || cooldown > 0}
          variant="ghost"
          onSaved={(card) => { setError(null); onCardChange(sense.id, card.id); }}
          onDeleted={() => onCardChange(sense.id, null)}
          onError={setError}
        />
      </View>
      {examples.slice(0, expanded ? undefined : 2).map((example, index) => (
        <View key={index} className="ml-5 gap-0.5 border-l-2 border-primary/40 pl-3">
          <Text selectable className="text-sm">{example.text}</Text>
          {mode === 'en-vi' && example.translation ? (
            <Text selectable variant="caption">{example.translation}</Text>
          ) : null}
        </View>
      ))}
      {examples.length > 2 ? (
        <Button
          variant="ghost"
          size="sm"
          className="ml-5 min-h-11 self-start px-1"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(value => !value)}
        >
          {expanded ? t('lexicon.showLess') : t('lexicon.moreExamples', { count: examples.length - 2 })}
        </Button>
      ) : null}
      {sense.translationStatus === 'VERIFIED' ? (
        <View className="ml-5 flex-row items-center gap-1">
          <Icon icon={CheckCircle2} size="inline" tone="success" />
          <Text variant="caption" className="shrink font-medium text-success">{t('lexicon.verified')}</Text>
        </View>
      ) : null}
      {tooLong ? <AlertBanner tone="warning" message={t('lexicon.saveTooLong')} /> : null}
      {error && !(error instanceof ApiError && error.status === 403) ? <AlertBanner tone="error" message={t(lexiconErrorKey(error, true))} /> : null}
      {cooldown > 0 ? <Text variant="caption">{t('lexicon.retryIn', { seconds: cooldown })}</Text> : null}
    </View>
  );
}
