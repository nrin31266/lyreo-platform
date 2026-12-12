import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { AskAiTrigger } from '@/features/chat/ask-ai-trigger';
import { APP_ROUTES, buildLexiconSearchRoute, type LexiconEntryTarget } from '@/navigation/routes';
import { spacing } from '@/theme';
import { LexiconErrorState } from './components/lexicon-error-state';
import { LexiconFormsSection } from './components/lexicon-forms-section';
import { LexiconPronunciationSection } from './components/lexicon-pronunciation-section';
import { LexiconSenseSection } from './components/lexicon-sense-section';
import { availableReadingModes, preferredReadingMode, senseGroups } from './presentation';
import { useLexiconEntry } from './queries';
import { useSavedVocabularyStatus } from '@/features/vocabulary/use-saved-vocabulary-status';
import type { LexiconEntry, ReadingMode } from './types';

export function LexiconEntryScreen({ target, senseId, surface }: { target: LexiconEntryTarget | null; senseId?: string; surface?: string }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const result = useLexiconEntry(target);
  return (
    <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
      <BackButton label={t('lexicon.back')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: spacing.lg }}
        keyboardShouldPersistTaps="handled"
      >
      <View className="gap-3">
      {!target ? <EmptyState title={t('lexicon.invalidLink')} message={t('lexicon.errors.notFound')} />
        : result.data ? <LexiconEntryContent key={`${result.data.id}-${senseId ?? ''}`} entry={result.data} senseId={senseId} />
          : result.isError ? <LexiconErrorState error={result.error} onRetry={() => void result.refetch()} />
            : <View className="gap-4" accessibilityLabel={t('lexicon.loading')}><Skeleton className="h-16" /><Skeleton className="h-44" /><Skeleton className="h-64" /></View>}
      {result.data && result.isError ? <LexiconErrorState error={result.error} onRetry={() => void result.refetch()} /> : null}
      {(!target || result.isError) && !result.data ? <Button variant="outline" className="min-h-12" onPress={() => router.push(buildLexiconSearchRoute(surface))}>{t('lexicon.searchAgain')}</Button> : null}
      </View>
      </ScrollView>
    </Screen>
  );
}

function LexiconEntryContent({ entry, senseId }: { entry: LexiconEntry; senseId?: string }) {
  const { t, i18n } = useTranslation('mobile');
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [choice, setChoice] = useState<ReadingMode | null>(null);
  const modes = availableReadingModes(entry);
  const focusedSense = entry.senses.find((sense) => sense.id === senseId) ?? entry.senses[0];
  const mode = choice && modes.includes(choice) ? choice : preferredReadingMode(entry, locale, senseId);
  const groups = senseGroups(entry, mode);
  const reading = entry.pronunciationVariants.find(variant => variant.notation);
  const [savedLocally, setSavedLocally] = useState<ReadonlyMap<string, number>>(() => new Map());
  const savedTargets = useMemo(() => entry.senses.map(sense => ({ type: 'LEXICON_SENSE' as const, lexiconSenseId: sense.id })), [entry.senses]);
  const savedStatus = useSavedVocabularyStatus(savedTargets);
  const savedVersion = savedStatus.dataUpdatedAt ?? 0;
  const knownSavedSenseIds = useMemo(() => new Set([...savedStatus.savedLexiconSenseIds,
    ...[...savedLocally].filter(([, version]) => version === savedVersion).map(([id]) => id),
  ]), [savedStatus.savedLexiconSenseIds, savedLocally, savedVersion]);
  // Local success survives a failed lookup, but cannot override a newer authoritative deletion.
  const onSaved = useCallback((id: string) => setSavedLocally(previous => new Map(previous).set(id, savedVersion)), [savedVersion]);
  const totalMeanings = groups.reduce((sum, group) => sum + group.senses.length, 0);
  return (
    <View className="gap-3.5">
      <View className="gap-2 rounded-xl border border-primary/20 bg-primary-subtle/50 p-4">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <Text variant="h1" selectable accessibilityRole="header" className="min-w-0 flex-1 text-foreground">
            {entry.canonicalForm}
          </Text>
          <Badge tone="primary" label={t(`lexicon.types.${entry.type}`)} />
        </View>
        {reading?.notation ? (
          <View className="flex-row flex-wrap items-center gap-2">
            <Text selectable className="text-base font-medium leading-6 text-foreground/90">
              {reading.notation}
            </Text>
            {reading.regions.length ? (
              <View className="rounded-full border border-border/60 bg-surface/80 px-2.5 py-0.5">
                <Text variant="caption" className="font-medium text-muted-foreground">
                  {reading.regions.join(' · ')}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
      <SegmentedControl<ReadingMode> value={mode} onValueChange={setChoice} accessibilityLabel={t('lexicon.readingMode')} options={[
        { value: 'en-vi', label: t('lexicon.modeVi'), disabled: !modes.includes('en-vi') },
        { value: 'en-en', label: t('lexicon.modeEn'), disabled: !modes.includes('en-en') },
      ]} />
      {!modes.includes('en-vi') ? <AlertBanner message={t('lexicon.missingVi')} /> : null}
      {!modes.includes('en-en') ? <AlertBanner message={t('lexicon.missingEn')} /> : null}
      <LexiconPronunciationSection entry={entry} />
      <AskAiTrigger className="self-start" context={{
        sourceType: 'lexicon_entry', title: entry.canonicalForm,
        excerpt: focusedSense?.definitionEn ?? focusedSense?.translationVi ?? undefined,
      }} />
      <View className="gap-2.5">
        <View className="flex-row items-center justify-between gap-2 px-0.5">
          <Text variant="h2" accessibilityRole="header">{t('lexicon.meanings')}</Text>
          {totalMeanings > 0 ? (
            <View className="rounded-full bg-muted px-2.5 py-0.5">
              <Text variant="caption" className="font-medium text-muted-foreground">
                {t('lexicon.meaningCount', { count: totalMeanings })}
              </Text>
            </View>
          ) : null}
        </View>
        {savedStatus.isLoading ? <Text variant="caption">{t('lexicon.checkingSaved')}</Text> : null}
        {savedStatus.isError ? <View className="gap-1"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="ghost" onPress={() => void savedStatus.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
        {groups.length ? groups.map((group, index) => <LexiconSenseSection key={`${mode}-${group.item.id}`} entry={entry} item={group.item} senses={group.senses} mode={mode} defaultExpanded={index === 0} highlightedSenseId={senseId} savedSenseIds={knownSavedSenseIds} onSaved={onSaved} />) : <EmptyState title={t('lexicon.noMeanings')} message={t('lexicon.noMeaningsDescription')} />}
      </View>
      <LexiconFormsSection entry={entry} />
    </View>
  );
}
