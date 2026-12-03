import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BookOpen, Pause, Volume2 } from 'lucide-react-native';
import { AlertBanner } from '@/components/ui/alert-banner';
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
import { coreMediaUrl, StudyAccessBlocked, StudyAttribution, StudyDisclosure, StudyFailure, StudyFrame, StudyLoading } from './components/study-shared';

export function VocabularyEntryScreen({ unitId, entryId }: { unitId: string | null; entryId: string | null }) {
  const query = useVocabularyUnit(unitId), access = useStudyAccess(query.data), insets = useSafeAreaInsets();
  const fallback = unitId ? buildVocabularyUnitRoute(unitId) : undefined;
  if (!unitId || !entryId || query.isError) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid={!unitId || !entryId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame fallbackHref={fallback}><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading /></StudyFrame>;
  const entry = query.data.entries.find(item => item.id === entryId);
  if (!entry) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid error={null} onRetry={() => void query.refetch()} /></StudyFrame>;
  return <StudyFrame fallbackHref={fallback}><ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: insets.bottom + 20, gap: 12 }} keyboardShouldPersistTaps="handled">
    <EntryContent key={`${entry.id}:${entry.revision}`} entry={entry} unitId={unitId} level={query.data.level} />
    <StudyAttribution value={query.data.attribution} />
  </ScrollView></StudyFrame>;
}

function EntryContent({ entry, unitId, level }: { entry: StudyEntry; unitId: string; level: string }) {
  const audio = useVocabularyAudio(entry, true);
  return <VocabularyEntryDetails entry={entry} unitId={unitId} level={level} audio={audio} />;
}

/** Shared back-of-card content; the owning screen supplies its single audio player. */
export function VocabularyEntryDetails({ entry, unitId, level, audio, hideHeader = false }: {
  entry: StudyEntry; unitId: string; level: string; audio: ReturnType<typeof useVocabularyAudio>; hideHeader?: boolean;
}) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter();
  const cooldown = useRetryCooldown(audio.error);
  const [saveError, setSaveError] = useState<unknown>(null);
  const targets = useMemo<SavedVocabularyTarget[]>(() => entry.content.senses.map((_, senseIndex) => ({ type: 'ENTRY_SENSE', sourceEntryId: entry.id, senseIndex })), [entry.content.senses, entry.id]);
  const saved = useSavedVocabularyStatus(targets), content = entry.content;
  const image = protectedEntryMedia(entry, 'image');
  const audioButton = (slot: EntryAudioSlot, label: string) => {
    const current = audio.currentSlot === slot;
    return protectedEntryMedia(entry, slot) ? <Button variant="outline" size="sm" className="min-h-12" loading={current && audio.isLoading} disabled={cooldown > 0}
      accessibilityLabel={t(current && audio.isPlaying ? 'vocabularyStudy.pause' : 'vocabularyStudy.listen', { label })}
      leftIcon={<Icon icon={current && audio.isPlaying ? Pause : Volume2} size={18} />} onPress={() => void audio.toggle(slot)}>
      {current && audio.isPlaying ? t('vocabularyStudy.pause') : label}
    </Button> : null;
  };
  return <View className="gap-3">
    {!hideHeader ? <View className="gap-2"><View className="flex-row items-start justify-between gap-2"><Text variant="h1" selectable accessibilityRole="header" className="flex-1">{entry.term}</Text><Badge label={level} tone="primary" /></View>
      <View className="flex-row flex-wrap gap-x-5 gap-y-3">
        <View className="gap-1">{content.ipaUk ? <Text selectable>UK {content.ipaUk}</Text> : null}{audioButton('ukAudio', 'UK')}</View>
        <View className="gap-1">{content.ipaUs ? <Text selectable>US {content.ipaUs}</Text> : null}{audioButton('usAudio', 'US')}</View>
      </View>
      {audio.isLoading ? <Text variant="caption" accessibilityLiveRegion="polite">{t('vocabularyStudy.preparingAudio')}</Text> : null}
      {audio.error ? <AlertBanner message={`${t('vocabularyStudy.audioError')}${cooldown ? ` ${t('lexicon.retryIn', { seconds: cooldown })}` : ''}`} /> : null}
    </View> : <Badge label={level} tone="primary" />}
    {saved.isError ? <View className="gap-2"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="outline" size="sm" onPress={() => void saved.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
    {saveError ? <AlertBanner message={t(studyErrorKey(saveError))} /> : null}
    <View>{content.senses.map((sense, senseIndex) => {
      const isSaved = saved.savedEntrySenseKeys.has(savedTargetKey(targets[senseIndex]));
      const secondary = i18n.language.startsWith('vi') ? sense.definitionEn : sense.meaningVi;
      return <View key={senseIndex} className="gap-2 border-t border-border py-3">
        <View className="flex-row flex-wrap items-center justify-between gap-2"><Text variant="caption" className="font-semibold">{sense.pos}</Text>
          <SaveWordButton key={`${senseIndex}:${isSaved}`} item={entrySaveInput(entry, unitId, senseIndex)} saved={isSaved} disabled={isSaved || saved.isLoading || saved.isError} className="min-h-12" onSaved={() => setSaveError(null)} onError={setSaveError} />
        </View>
        <Text selectable className="text-base leading-6">{primaryMeaning(sense, i18n.language)}</Text>
        {secondary && secondary !== primaryMeaning(sense, i18n.language) ? <Text selectable className="text-muted-foreground">{secondary}</Text> : null}
      </View>;
    })}</View>
    {image ? <AuthImage uri={coreMediaUrl(image)} cacheKey={`vocabulary-entry:${entry.id}:${entry.revision}:${entry.imageId}`} fallbackVariant="cover" contentFit="contain" accessibilityLabel={entry.term} style={{ width: '100%', height: hideHeader ? 96 : 128 }} /> : null}
    <View className="gap-3"><Text variant="h2" accessibilityRole="header">{t('vocabularyStudy.examples')}</Text>
      {content.examples.map((example, index) => <View key={index} className="gap-2 border-t border-border py-3">
        <Text selectable className="text-base leading-6">{example}</Text>{content.examplesVi?.[index] ? <Text selectable className="text-muted-foreground">{content.examplesVi[index]}</Text> : null}
        {index < 2 ? audioButton(index === 0 ? 'exampleAudio' : 'secondExampleAudio', t('vocabularyStudy.exampleNumber', { number: index + 1 })) : null}
        {index < 2 && !protectedEntryMedia(entry, index === 0 ? 'exampleAudio' : 'secondExampleAudio') ? <Text variant="caption">{t('vocabularyStudy.noExampleAudio')}</Text> : null}
      </View>)}
    </View>
    <Button variant="outline" leftIcon={<Icon icon={BookOpen} size={18} />} onPress={() => { audio.stop(); router.push(buildLexiconSearchRoute(entry.term)); }}>{t('vocabularyStudy.openDictionary')}</Button>
    <StudyDisclosure title={t('vocabularyStudy.related')}>
      {content.collocations.length ? <View className="gap-2"><Text className="font-semibold">{t('vocabularyStudy.collocations')}</Text>{content.collocations.map((item, index) => <View key={index}><Text selectable>{item}</Text>{content.collocationsVi?.[index] ? <Text selectable variant="caption">{content.collocationsVi[index]}</Text> : null}</View>)}</View> : null}
      {(['family', 'synonyms', 'antonyms'] as const).map(key => content[key].length ? <View key={key} className="gap-1"><Text className="font-semibold">{t(`vocabularyStudy.${key}`)}</Text><Text selectable>{content[key].join(', ')}</Text></View> : null)}
      {content.contextNotes?.length ? <View className="gap-2"><Text className="font-semibold">{t('vocabularyStudy.contextNotes')}</Text>{content.contextNotes.map((note, index) => <View key={index}>{note.pos ? <Text variant="caption">{note.pos}</Text> : null}{note.meaningVi ? <Text selectable>{note.meaningVi}</Text> : null}</View>)}</View> : null}
      {!content.collocations.length && !content.family.length && !content.synonyms.length && !content.antonyms.length && !content.contextNotes?.length ? <Text variant="caption">{t('vocabularyStudy.noRelated')}</Text> : null}
    </StudyDisclosure>
    {content.needsReview ? <AlertBanner message={t('vocabularyStudy.needsReview')} /> : null}
  </View>;
}
