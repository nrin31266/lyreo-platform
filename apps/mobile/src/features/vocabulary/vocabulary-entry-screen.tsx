import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookOpen, Pause, Volume2 } from 'lucide-react-native';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Card } from '@/components/ui/card';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Badge } from '@/components/ui/badge';
import { AuthImage } from '@/media/auth-image';
import { buildLexiconSearchRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { useVocabularyUnit } from './study-queries';
import { useStudyAccess } from './use-study-access';
import { useVocabularyAudio } from './use-vocabulary-audio';
import { useSavedVocabularyStatus } from './use-saved-vocabulary-status';
import { savedTargetKey, type SavedVocabularyTarget } from './saved-vocabulary-api';
import { SaveWordButton } from './save-word-button';
import { entrySaveInput, primaryMeaning, protectedEntryMedia, studyErrorKey } from './study-presentation';
import type { EntryAudioSlot, StudyEntry } from './study-types';
import { coreMediaUrl, StudyAccessBlocked, StudyDisclosure, StudyFailure, StudyFrame, StudyLoading } from './components/study-shared';

export function VocabularyEntryScreen({ unitId, entryId }: { unitId: string | null; entryId: string | null }) {
  const query = useVocabularyUnit(unitId), access = useStudyAccess(query.data), insets = useSafeAreaInsets();
  const fallback = unitId ? buildVocabularyUnitRoute(unitId) : undefined;
  if (!unitId || !entryId || query.isError) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid={!unitId || !entryId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame fallbackHref={fallback}><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading variant="detail" /></StudyFrame>;
  const entry = query.data.entries.find(item => item.id === entryId);
  if (!entry) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid error={null} onRetry={() => void query.refetch()} /></StudyFrame>;
  return <StudyFrame fallbackHref={fallback}><ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 24, gap: 14 }} keyboardShouldPersistTaps="handled">
    <EntryContent key={`${entry.id}:${entry.revision}`} entry={entry} unitId={unitId} level={query.data.level} />
  </ScrollView></StudyFrame>;
}

function EntryContent({ entry, unitId, level }: { entry: StudyEntry; unitId: string; level: string }) {
  const audio = useVocabularyAudio(entry, true);
  return <VocabularyEntryDetails entry={entry} unitId={unitId} level={level} audio={audio} />;
}

function VocabularyEntryDetails({ entry, unitId, level, audio }: {
  entry: StudyEntry; unitId: string; level: string; audio: ReturnType<typeof useVocabularyAudio>;
}) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter();
  const cooldown = useRetryCooldown(audio.error);
  const [saveError, setSaveError] = useState<unknown>(null);
  const targets = useMemo<SavedVocabularyTarget[]>(() => entry.content.senses.map((_, senseIndex) => ({ type: 'ENTRY_SENSE', sourceEntryId: entry.id, senseIndex })), [entry.content.senses, entry.id]);
  const saved = useSavedVocabularyStatus(targets), content = entry.content;
  const image = protectedEntryMedia(entry, 'image');
  const entryImage = image ? <AuthImage uri={coreMediaUrl(image)} cacheKey={`vocabulary-entry:${entry.id}:${entry.revision}:${entry.imageId}`}
    fallbackVariant="cover" contentFit="contain" accessibilityLabel={entry.term} className="rounded-2xl" style={{ width: '100%', height: 144 }} /> : null;
  const audioButton = (slot: EntryAudioSlot, label: string) => {
    const current = audio.currentSlot === slot;
    return protectedEntryMedia(entry, slot) ? <Button variant="outline" size="sm" className="min-h-11 rounded-full bg-surface" loading={current && audio.isLoading} disabled={cooldown > 0}
      accessibilityLabel={t(current && audio.isPlaying ? 'vocabularyStudy.pause' : 'vocabularyStudy.listen', { label })}
      leftIcon={<Icon icon={current && audio.isPlaying ? Pause : Volume2} tone="primary" size="inline" />} onPress={() => void audio.toggle(slot)}>
      {current && audio.isPlaying ? t('vocabularyStudy.pause') : label}
    </Button> : null;
  };
  const related = (
    <>
      {content.collocations.length ? <View className="gap-2"><Text className="font-semibold">{t('vocabularyStudy.collocations')}</Text>{content.collocations.map((item, index) => <View key={index}><Text selectable>{item}</Text>{content.collocationsVi?.[index] ? <Text selectable variant="caption">{content.collocationsVi[index]}</Text> : null}</View>)}</View> : null}
      {(['family', 'synonyms', 'antonyms'] as const).map(key => content[key].length ? <View key={key} className="gap-1"><Text className="font-semibold">{t(`vocabularyStudy.${key}`)}</Text><Text selectable>{content[key].join(', ')}</Text></View> : null)}
      {content.contextNotes?.length ? <View className="gap-2"><Text className="font-semibold">{t('vocabularyStudy.contextNotes')}</Text>{content.contextNotes.map((note, index) => <View key={index} className="gap-1"><PartOfSpeechBadge pos={note.pos} />{note.meaningVi ? <Text selectable>{note.meaningVi}</Text> : null}</View>)}</View> : null}
    </>
  );
  const hasRelated = Boolean(content.collocations.length || content.family.length || content.synonyms.length || content.antonyms.length || content.contextNotes?.length);

  return (
    <View className="gap-4">
      <Card padding="md" className="gap-3 rounded-3xl border-primary/20 bg-primary-subtle">
        <View className="flex-row items-start justify-between gap-2">
          <Text variant="display" selectable accessibilityRole="header" className="flex-1 text-primary-subtle-foreground">
            {entry.term}
          </Text>
          <Badge label={level} tone="primary" />
        </View>
        <View className="flex-row flex-wrap items-center gap-3">
          {(['ukAudio', 'usAudio'] as const).map((slot) => {
            const label = slot === 'ukAudio' ? 'UK' : 'US';
            const ipa = slot === 'ukAudio' ? content.ipaUk : content.ipaUs;
            const btn = audioButton(slot, ipa ? `${label} · ${ipa}` : label);
            if (btn) return <View key={slot}>{btn}</View>;
            return ipa ? <Text key={slot} selectable variant="caption" className="font-medium text-muted-foreground">{label} {ipa}</Text> : null;
          })}
        </View>
        {audio.isLoading ? <Text variant="caption" accessibilityLiveRegion="polite">{t('vocabularyStudy.preparingAudio')}</Text> : null}
        {audio.error ? <AlertBanner message={`${t('vocabularyStudy.audioError')}${cooldown ? ` ${t('lexicon.retryIn', { seconds: cooldown })}` : ''}`} /> : null}
      </Card>

      {saved.isError ? <View className="gap-2"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="outline" size="sm" onPress={() => void saved.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
      {saveError ? <AlertBanner message={t(studyErrorKey(saveError))} /> : null}

      <View className="gap-2.5">
        {content.senses.map((sense, senseIndex) => {
          const key = savedTargetKey(targets[senseIndex]);
          const isSaved = saved.savedEntrySenseKeys.has(key);
          const cardId = saved.cardIdByTargetKey?.get(key) ?? null;
          const secondary = i18n.language.startsWith('vi') ? sense.definitionEn : sense.meaningVi;
          const primary = primaryMeaning(sense, i18n.language);
          return (
            <Card key={senseIndex} padding="sm" className="gap-2 rounded-2xl border-border/80 bg-surface">
              <View className="flex-row flex-wrap items-center justify-between gap-2">
                <PartOfSpeechBadge pos={sense.pos} />
                <SaveWordButton
                  key={`${senseIndex}:${isSaved}`}
                  item={entrySaveInput(entry, unitId, senseIndex)}
                  saved={isSaved}
                  cardId={cardId}
                  disabled={saved.isLoading || saved.isError}
                  className="min-h-11 rounded-full"
                  onSaved={() => setSaveError(null)}
                  onError={setSaveError}
                />
              </View>
              <Text selectable className="text-base font-medium leading-6">{primary}</Text>
              {secondary && secondary !== primary ? <Text selectable className="text-muted-foreground">{secondary}</Text> : null}
            </Card>
          );
        })}
      </View>

      {entryImage}

      {content.examples.length ? (
        <View className="gap-2.5">
          <Text variant="h2" accessibilityRole="header">{t('vocabularyStudy.examples')}</Text>
          {content.examples.map((example, index) => (
            <Card key={index} padding="sm" className="gap-2 rounded-2xl border-border/60 bg-surface-subtle">
              <Text selectable className="text-base leading-6">{example}</Text>
              {content.examplesVi?.[index] ? <Text selectable className="text-muted-foreground">{content.examplesVi[index]}</Text> : null}
              {index < 2 ? audioButton(index === 0 ? 'exampleAudio' : 'secondExampleAudio', t('vocabularyStudy.exampleNumber', { number: index + 1 })) : null}
            </Card>
          ))}
        </View>
      ) : null}

      <Button variant="outline" className="min-h-12 rounded-2xl" leftIcon={<Icon icon={BookOpen} />} onPress={() => { audio.stop(); router.push(buildLexiconSearchRoute(entry.term)); }}>
        {t('vocabularyStudy.openDictionary')}
      </Button>

      <StudyDisclosure title={t('vocabularyStudy.related')}>
        {hasRelated ? related : <Text variant="caption">{t('vocabularyStudy.noRelated')}</Text>}
      </StudyDisclosure>

      {content.needsReview ? <AlertBanner message={t('vocabularyStudy.needsReview')} /> : null}
    </View>
  );
}
