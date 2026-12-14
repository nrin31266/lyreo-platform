import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Screen } from '@/components/ui/screen';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { AskAiTrigger } from '@/features/chat/ask-ai-trigger';
import { dictionaryExcerpt } from '@/features/chat/study-excerpt';
import { APP_ROUTES, buildLexiconSearchRoute, type LexiconEntryTarget } from '@/navigation/routes';
import { spacing } from '@/theme';
import { LexiconErrorState } from './components/lexicon-error-state';
import { LexiconFormsSection } from './components/lexicon-forms-section';
import { LexiconPronunciationSection } from './components/lexicon-pronunciation-section';
import { LexiconSenseSection } from './components/lexicon-sense-section';
import { availableReadingModes, preferredReadingMode, senseGroups } from './presentation';
import { useLexiconEntry } from './queries';
import { savedTargetKey } from '@/features/vocabulary/saved-vocabulary-api';
import { useSavedVocabularyStatus } from '@/features/vocabulary/use-saved-vocabulary-status';
import type { LexiconEntry, ReadingMode } from './types';

export function LexiconEntryBody({
  target,
  senseId,
  surface,
  onSearchAgain,
}: {
  target: LexiconEntryTarget | null;
  senseId?: string;
  surface?: string;
  onSearchAgain?: () => void;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const result = useLexiconEntry(target);
  const handleSearchAgain = onSearchAgain ?? (() => router.push(buildLexiconSearchRoute(surface)));

  return (
    <ScrollView
      className="min-h-0 flex-1"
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
        {(!target || result.isError) && !result.data ? (
          <Button variant="outline" className="min-h-12" onPress={handleSearchAgain}>
            {t('lexicon.searchAgain')}
          </Button>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function LexiconEntryScreen({ target, senseId, surface }: { target: LexiconEntryTarget | null; senseId?: string; surface?: string }) {
  const { t } = useTranslation('mobile');
  return (
    <Screen scroll={false} contentWidth="reading" contentClassName="gap-1">
      <BackButton label={t('lexicon.back')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
      <LexiconEntryBody target={target} senseId={senseId} surface={surface} />
    </Screen>
  );
}

function LexiconEntryContent({ entry, senseId }: { entry: LexiconEntry; senseId?: string }) {
  const { t, i18n } = useTranslation('mobile');
  const locale = i18n.resolvedLanguage ?? i18n.language;
  const [choice, setChoice] = useState<ReadingMode | null>(null);
  const modes = availableReadingModes(entry);
  const mode = choice && modes.includes(choice) ? choice : preferredReadingMode(entry, locale, senseId);
  const groups = useMemo(() => senseGroups(entry, mode), [entry, mode]);
  const [localChanges, setLocalChanges] = useState<ReadonlyMap<string, { version: number; cardId: string | null }>>(() => new Map());
  const savedTargets = useMemo(() => entry.senses.map(sense => ({ type: 'LEXICON_SENSE' as const, lexiconSenseId: sense.id })), [entry.senses]);
  const savedStatus = useSavedVocabularyStatus(savedTargets);
  const savedVersion = savedStatus.dataUpdatedAt ?? 0;
  // Keep the result of a successful save/delete if a status refresh fails.
  // A newer successful lookup always wins, including deletions from another screen.
  const savedCards = useMemo(() => {
    const cards = new Map<string, string | undefined>();
    for (const target of savedTargets) {
      if (savedStatus.savedLexiconSenseIds.has(target.lexiconSenseId)) {
        cards.set(target.lexiconSenseId, savedStatus.cardIdByTargetKey?.get(savedTargetKey(target)));
      }
    }
    for (const [id, change] of localChanges) {
      if (change.version !== savedVersion) continue;
      if (change.cardId === null) cards.delete(id);
      else cards.set(id, change.cardId);
    }
    return cards;
  }, [savedTargets, savedStatus.savedLexiconSenseIds, savedStatus.cardIdByTargetKey, localChanges, savedVersion]);
  const onCardChange = useCallback((id: string, cardId: string | null) => {
    setLocalChanges(previous => new Map(previous).set(id, { version: savedVersion, cardId }));
  }, [savedVersion]);
  const totalMeanings = groups.reduce((sum, group) => sum + group.senses.length, 0);
  return (
    <View className="gap-3">
      <View className="gap-3 rounded-xl border border-border/70 bg-surface p-4">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View className="min-w-0 flex-1 flex-row flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <Text variant="display" selectable accessibilityRole="header" className="shrink">
              {entry.canonicalForm}
            </Text>
            <View className="rounded-full bg-primary-subtle px-2.5 py-0.5">
              <Text variant="caption" className="font-semibold text-primary-subtle-foreground">{t(`lexicon.types.${entry.type}`)}</Text>
            </View>
          </View>
          <AskAiTrigger context={{
            sourceType: 'lexicon_entry', title: entry.canonicalForm,
            excerpt: dictionaryExcerpt(groups, mode, senseId),
          }} />
        </View>
        <LexiconPronunciationSection entry={entry} />
      </View>
      <UnderlineTabs<ReadingMode>
        value={mode}
        onValueChange={setChoice}
        accessibilityLabel={t('lexicon.readingMode')}
        options={[
          { value: 'en-vi', label: t('lexicon.modeVi'), disabled: !modes.includes('en-vi') },
          { value: 'en-en', label: t('lexicon.modeEn'), disabled: !modes.includes('en-en') },
        ]}
      />
      {!modes.includes('en-vi') ? <AlertBanner message={t('lexicon.missingVi')} /> : null}
      {!modes.includes('en-en') ? <AlertBanner message={t('lexicon.missingEn')} /> : null}
      <View className="gap-2.5">
        <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
          <Text variant="h3" accessibilityRole="header">{t('lexicon.meanings')}</Text>
          {totalMeanings > 0 ? (
            <Text variant="caption" numeric>{t('lexicon.meaningCount', { count: totalMeanings })}</Text>
          ) : null}
        </View>
        {savedStatus.isLoading ? <Text variant="caption">{t('lexicon.checkingSaved')}</Text> : null}
        {savedStatus.isError ? <View className="gap-1"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="ghost" onPress={() => void savedStatus.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
        {groups.length ? groups.map((group) => (
          <LexiconSenseSection
            key={`${mode}-${group.item.id}`}
            entry={entry}
            item={group.item}
            senses={group.senses}
            mode={mode}
            defaultExpanded
            highlightedSenseId={senseId}
            savedCards={savedCards}
            onCardChange={onCardChange}
          />
        )) : <EmptyState title={t('lexicon.noMeanings')} message={t('lexicon.noMeaningsDescription')} />}
      </View>
      <LexiconFormsSection entry={entry} />
    </View>
  );
}
