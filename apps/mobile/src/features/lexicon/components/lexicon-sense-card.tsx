import { CheckCircle2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { SaveWordButton } from '@/features/vocabulary/save-word-button';
import { cn } from '@/lib/utils';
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
  return (
    <View
      className={cn(
        'gap-2.5 py-3',
        number > 1 ? 'border-t border-border/60' : '',
        highlighted ? 'my-1 rounded-lg border border-primary/20 bg-primary-subtle/60 px-3' : '',
      )}
    >
      <View className="flex-row items-start gap-2.5">
        <View className="mt-0.5 h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-subtle">
          <Text variant="caption" numeric className="font-bold text-primary">
            {number}
          </Text>
        </View>
        <Text selectable className="min-w-0 flex-1 text-base leading-6 text-foreground">
          {senseDefinition(sense, mode)}
        </Text>
      </View>
      {sense.matchedQualifier ? <Text variant="caption" className="pl-8 text-muted-foreground">{sense.matchedQualifier}</Text> : null}
      {sense.tags.length ? (
        <View className="flex-row flex-wrap gap-1.5 pl-8">
          {sense.tags.map((tag, index) => <Badge key={`${tag}-${index}`} label={tag} tone="outline" />)}
        </View>
      ) : null}
      {examples.slice(0, expanded ? undefined : 2).map((example, index) => (
        <View key={index} className="ml-8 gap-1 rounded-lg border-l-2 border-primary/40 bg-muted/45 px-3 py-2">
          <Text selectable className="text-sm leading-5 text-foreground">{example.text}</Text>
          {mode === 'en-vi' && example.translation ? (
            <Text selectable variant="caption" className="leading-4 text-muted-foreground">{example.translation}</Text>
          ) : null}
        </View>
      ))}
      {examples.length > 2 ? (
        <Button
          variant="ghost"
          size="sm"
          shape="pill"
          className="ml-6 self-start"
          accessibilityState={{ expanded }}
          onPress={() => setExpanded(value => !value)}
        >
          {expanded ? t('lexicon.showLess') : t('lexicon.moreExamples', { count: examples.length - 2 })}
        </Button>
      ) : null}
      <View className="flex-row flex-wrap items-center justify-between gap-2 pl-8 pt-0.5">
        <View className="min-w-0 flex-1 flex-row items-center gap-1">
          {sense.translationStatus === 'VERIFIED' ? (
            <>
              <Icon icon={CheckCircle2} size="inline" tone="success" accessible={false} />
              <Text variant="caption" className="font-medium text-success">{t('lexicon.verified')}</Text>
            </>
          ) : null}
        </View>
        <SaveWordButton
          key={`${sense.id}-${saved}`}
          item={input}
          saved={saved}
          disabled={tooLong || cooldown > 0}
          variant="outline"
          size="sm"
          className="min-h-10 rounded-full px-3.5"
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
