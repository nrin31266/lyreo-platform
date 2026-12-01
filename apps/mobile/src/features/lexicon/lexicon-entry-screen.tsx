import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { APP_ROUTES, buildLexiconSearchRoute, type LexiconEntryTarget } from '@/navigation/routes';
import { LexiconAttribution } from './components/lexicon-attribution';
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
  const insets = useSafeAreaInsets();
  return (
    <Screen scroll={false} edges={['top']} padded={false} className="px-4 pt-3">
      <View className="pb-1"><BackButton label={t('lexicon.back')} fallbackHref={APP_ROUTES.tabs.vocabulary} /></View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 20 }} keyboardShouldPersistTaps="handled">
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
  return (
    <View className="gap-3">
      <View className="gap-1.5">
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text variant="h1" selectable accessibilityRole="header" className="shrink">{entry.canonicalForm}</Text>
          <Badge tone="primary" label={t(`lexicon.types.${entry.type}`)} />
        </View>
        {reading?.notation ? <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text selectable className="text-lg leading-7">{reading.notation}</Text>
          {reading.regions.length ? <Text variant="caption">{reading.regions.join(' · ')}</Text> : null}
        </View> : null}
      </View>
      <SegmentedControl<ReadingMode> value={mode} onValueChange={setChoice} accessibilityLabel={t('lexicon.readingMode')} options={[
        { value: 'en-vi', label: t('lexicon.modeVi'), disabled: !modes.includes('en-vi') },
        { value: 'en-en', label: t('lexicon.modeEn'), disabled: !modes.includes('en-en') },
      ]} />
      {!modes.includes('en-vi') ? <AlertBanner message={t('lexicon.missingVi')} /> : null}
      {!modes.includes('en-en') ? <AlertBanner message={t('lexicon.missingEn')} /> : null}
      <LexiconPronunciationSection entry={entry} />
      <View className="gap-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text variant="h2" accessibilityRole="header">{t('lexicon.meanings')}</Text>
          <Text variant="caption">{t('lexicon.meaningCount', { count: groups.reduce((sum, group) => sum + group.senses.length, 0) })}</Text>
        </View>
        {savedStatus.isLoading ? <Text variant="caption">{t('lexicon.checkingSaved')}</Text> : null}
        {savedStatus.isError ? <View className="gap-1"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="ghost" onPress={() => void savedStatus.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
        {groups.length ? groups.map((group, index) => <LexiconSenseSection key={`${mode}-${group.item.id}`} entry={entry} item={group.item} senses={group.senses} mode={mode} defaultExpanded={index === 0} highlightedSenseId={senseId} savedSenseIds={knownSavedSenseIds} onSaved={onSaved} />) : <EmptyState title={t('lexicon.noMeanings')} message={t('lexicon.noMeaningsDescription')} />}
      </View>
      <LexiconFormsSection entry={entry} />
      <LexiconAttribution licenseText={entry.licenseText} sourceMetadataJson={entry.sourceMetadataJson} sources={entry.senses.map(sense => sense.sourceContext.source).filter((source): source is string => typeof source === 'string')} />
    </View>
  );
}
