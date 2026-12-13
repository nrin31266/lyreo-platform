import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BookOpen, Pause, Volume2 } from 'lucide-react-native';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Card } from '@/components/ui/card';
import { CefrBadge, PartOfSpeechBadge } from '@/components/study/study-badges';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Badge } from '@/components/ui/badge';
import { AuthImage } from '@/media/auth-image';
import { buildLexiconSearchRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { AskAiTrigger } from '@/features/chat/ask-ai-trigger';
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
  const query = useVocabularyUnit(unitId), access = useStudyAccess(query.data);
  const fallback = unitId ? buildVocabularyUnitRoute(unitId) : undefined;
  if (!unitId || !entryId || query.isError) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid={!unitId || !entryId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame fallbackHref={fallback}><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading variant="detail" /></StudyFrame>;
  const entry = query.data.entries.find(item => item.id === entryId);
  if (!entry) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid error={null} onRetry={() => void query.refetch()} /></StudyFrame>;
  return (
    <StudyFrame fallbackHref={fallback}>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24, gap: 14 }}
        keyboardShouldPersistTaps="handled"
      >
        <EntryContent key={`${entry.id}:${entry.revision}`} entry={entry} unitId={unitId} level={query.data.level} />
      </ScrollView>
    </StudyFrame>
  );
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
  const entryImage = image ? (
    <View className="self-center overflow-hidden rounded-lg border border-border/60 bg-surface p-1.5">
      <AuthImage
        uri={coreMediaUrl(image)}
        cacheKey={`vocabulary-entry:${entry.id}:${entry.revision}:${entry.imageId}`}
        fallbackVariant="cover"
        contentFit="cover"
        accessibilityLabel={entry.term}
        className="rounded-md"
        style={{ width: 176, height: 176 }}
      />
    </View>
  ) : null;
  const audioButton = (slot: EntryAudioSlot, label: string) => {
    const current = audio.currentSlot === slot;
    return protectedEntryMedia(entry, slot) ? <Button variant="outline" size="sm" shape="pill" className="bg-surface" loading={current && audio.isLoading} disabled={cooldown > 0}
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
    <View className="gap-3.5">
      <Card padding="md" className="gap-2.5 rounded-lg border-primary/20 bg-primary-subtle">
        <View className="flex-row items-center justify-between gap-2">
          <Text variant="display" selectable accessibilityRole="header" className="flex-1 text-primary-subtle-foreground">
            {entry.term}
          </Text>
          <CefrBadge level={level} />
        </View>
        <View className="flex-row flex-wrap items-center gap-2">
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

      <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
        {content.senses.map((sense, senseIndex) => {
          const key = savedTargetKey(targets[senseIndex]);
          const isSaved = saved.savedEntrySenseKeys.has(key);
          const cardId = saved.cardIdByTargetKey?.get(key) ?? null;
          const secondary = i18n.language.startsWith('vi') ? sense.definitionEn : sense.meaningVi;
          const primary = primaryMeaning(sense, i18n.language);
          const isLast = senseIndex === content.senses.length - 1;
          return (
            <View
              key={senseIndex}
              className={`gap-1.5 px-3.5 py-3 ${!isLast ? 'border-b border-border/40' : ''}`}
            >
              <View className="flex-row items-center justify-between gap-2">
                <PartOfSpeechBadge pos={sense.pos} />
                <SaveWordButton
                  controlled
                  item={entrySaveInput(entry, unitId, senseIndex)}
                  saved={isSaved}
                  cardId={cardId}
                  disabled={saved.isLoading || saved.isError}
                  onSaved={() => setSaveError(null)}
                  onError={setSaveError}
                />
              </View>
              <Text selectable className="text-base font-semibold leading-6 text-foreground">{primary}</Text>
              {secondary && secondary !== primary ? (
                <Text selectable variant="caption" className="text-sm leading-5 text-muted-foreground">{secondary}</Text>
              ) : null}
              <AskAiTrigger variant="ghost" className="self-start" context={{
                sourceType: 'vocabulary_entry', title: entry.term, excerpt: primary,
              }} />
            </View>
          );
        })}
      </View>

      {entryImage}

      {content.examples.length ? (
        <View className="gap-2">
          <Text variant="h3" accessibilityRole="header">{t('vocabularyStudy.examples')}</Text>
          <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
            {content.examples.map((example, index) => {
              const isLast = index === content.examples.length - 1;
              return (
                <View key={index} className={`gap-1.5 px-3.5 py-3 ${!isLast ? 'border-b border-border/40' : ''}`}>
                  <Text selectable className="text-base leading-6 text-foreground">{example}</Text>
                  {content.examplesVi?.[index] ? (
                    <Text selectable className="text-sm leading-5 text-muted-foreground">{content.examplesVi[index]}</Text>
                  ) : null}
                  {index < 2 ? (
                    <View className="pt-0.5 self-start">
                      {audioButton(index === 0 ? 'exampleAudio' : 'secondExampleAudio', t('vocabularyStudy.exampleNumber', { number: index + 1 }))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ) : null}

      <Button variant="outline" leftIcon={<Icon icon={BookOpen} size="inline" />} onPress={() => { audio.stop(); router.push(buildLexiconSearchRoute(entry.term)); }}>
        {t('vocabularyStudy.openDictionary')}
      </Button>

      <StudyDisclosure title={t('vocabularyStudy.related')}>
        {hasRelated ? related : <Text variant="caption">{t('vocabularyStudy.noRelated')}</Text>}
      </StudyDisclosure>

      {content.needsReview ? <AlertBanner message={t('vocabularyStudy.needsReview')} /> : null}
    </View>
  );
}
