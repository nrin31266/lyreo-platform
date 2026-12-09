import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Pause, Volume2 } from 'lucide-react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Text } from '@/components/ui/text';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { getVocabularyUnit } from '../study-api';
import { entrySaveInput, primaryMeaning, protectedEntryMedia, revealAudioAssetId, studyErrorKey } from '../study-presentation';
import type { PracticeFeedback } from '../practice-types';
import type { StudyEntry } from '../study-types';
import { useStudyAccess } from '../use-study-access';
import { useSavedVocabularyStatus } from '../use-saved-vocabulary-status';
import { savedTargetKey, type SavedVocabularyTarget } from '../saved-vocabulary-api';
import { SaveWordButton } from '../save-word-button';
import { useVocabularyAudio } from '../use-vocabulary-audio';
import { StudyAccessBlocked, StudyFailure, StudyLoading } from './study-shared';

/** Only mounted after server reveal. One player remains mounted when the sense list is toggled. */
export function GuessReveal({ feedback, allowed = true, showDetails = true, claimAutoplay }: { feedback: PracticeFeedback; allowed?: boolean; showDetails?: boolean; claimAutoplay?: () => boolean }) {
  const { t } = useTranslation('mobile'), client = useApiClient();
  const pinned = useMemo<StudyEntry | null>(() => {
    if (!(feedback.ipaUk || feedback.ipaUs || feedback.ukAudioUrl || feedback.usAudioUrl
      || feedback.meaningVi || feedback.definitionEn || feedback.example)) return null;
    return {
      id: feedback.entryId, position: 0, term: feedback.baseTerm, revision: 0, progressStatus: '',
      content: {
        ipaUk: feedback.ipaUk ?? null, ipaUs: feedback.ipaUs ?? null,
        senses: feedback.meaningVi || feedback.definitionEn ? [{
          pos: '', meaningVi: feedback.meaningVi ?? '', definitionEn: feedback.definitionEn ?? '',
        }] : [],
        examples: feedback.example ? [feedback.example] : [],
        examplesVi: feedback.exampleVi ? [feedback.exampleVi] : [],
        collocations: [], collocationsVi: [], family: [], synonyms: [], antonyms: [], contextNotes: null, needsReview: null,
      },
      ukAudioId: revealAudioAssetId(feedback.entryId, feedback.ukAudioUrl),
      usAudioId: revealAudioAssetId(feedback.entryId, feedback.usAudioUrl),
      ukAudioUrl: feedback.ukAudioUrl ?? null, usAudioUrl: feedback.usAudioUrl ?? null,
      imageUrl: null, exampleAudioUrl: null, secondExampleAudioUrl: null,
      imageId: null, exampleAudioId: null, secondExampleAudioId: null,
    };
  }, [feedback]);
  const source = useQuery({ queryKey: queryKeys.vocabulary.unit(feedback.unitId ?? ''),
    enabled: Boolean(feedback.unitId) && allowed && (!pinned || showDetails),
    queryFn: ({ signal }) => getVocabularyUnit(client, feedback.unitId!, signal), retry: false, staleTime: 5 * 60_000 });
  const access = useStudyAccess(source.data);
  if (!allowed) return null;
  if (access.blocked) return <StudyAccessBlocked access={access} />;
  const catalogEntry = source.data?.id === feedback.unitId ? source.data?.entries.find(e => e.id === feedback.entryId) : null;
  const entry = showDetails ? catalogEntry ?? pinned : pinned ?? catalogEntry;
  if (!entry) {
    if (!feedback.unitId || source.data) return <Text>{t('guessWord.sourceUnavailable')}</Text>;
    if (source.isError) return <StudyFailure error={source.error} onRetry={() => void source.refetch()} />;
    return <StudyLoading />;
  }
  return <RevealedEntry entry={entry} unitId={feedback.unitId} allowed={allowed} showDetails={showDetails}
    pinned={entry === pinned} claimAutoplay={() => Boolean(claimAutoplay?.()) && entry.term.normalize('NFKC') === feedback.baseTerm.normalize('NFKC')} />;
}
function RevealedEntry({ entry, unitId, allowed, showDetails, pinned, claimAutoplay }: { entry: StudyEntry; unitId: string | null; allowed: boolean; showDetails: boolean; pinned: boolean; claimAutoplay?: () => boolean }) {
  const { t, i18n } = useTranslation('mobile'), audio = useVocabularyAudio(entry, allowed), cooldown = useRetryCooldown(audio.error);
  const [failure, setFailure] = useState<unknown>(null);
  const targets = useMemo<SavedVocabularyTarget[]>(() => entry.content.senses.map((_, senseIndex) => ({ type: 'ENTRY_SENSE', sourceEntryId: entry.id, senseIndex })), [entry]);
  const { preferences } = useLearnerPreferences();
  const slots = preferences.preferredAccent?.toUpperCase() === 'UK'
    ? (['ukAudio', 'usAudio'] as const) : (['usAudio', 'ukAudio'] as const);
  const saved = useSavedVocabularyStatus((showDetails || pinned) ? targets : []);
  useEffect(() => {
    // Expo Router's useFocusEffect may initialize after this component's first passive effect.
    // Do not consume the screen-owned intent until the actual player focus guard is ready.
    if (allowed && audio.canPlay && claimAutoplay?.()) void audio.playPronunciation();
  }, [allowed, audio.canPlay, audio.playPronunciation, claimAutoplay]);
  return <View className="gap-3">
    {showDetails ? <Text variant="h2" selectable>{entry.term}</Text> : null}
    <View className="flex-row flex-wrap gap-3">{slots.map(slot => {
      const label = slot === 'ukAudio' ? 'UK' : 'US', ipa = slot === 'ukAudio' ? entry.content.ipaUk : entry.content.ipaUs;
      return <View key={slot} className="gap-1">{ipa ? <Text selectable>{label} {ipa}</Text> : null}
        {protectedEntryMedia(entry, slot) ? <Button variant="outline" className="min-h-12" loading={audio.currentSlot === slot && audio.isLoading}
          disabled={cooldown > 0} leftIcon={<Icon icon={audio.currentSlot === slot && audio.isPlaying ? Pause : Volume2} />}
          accessibilityLabel={t(audio.currentSlot === slot && audio.isPlaying ? 'vocabularyStudy.pause' : 'vocabularyStudy.listen', { label })}
          onPress={() => void audio.toggle(slot)}>{label}</Button> : null}</View>;
    })}</View>
    {audio.error ? <AlertBanner message={`${t('vocabularyStudy.audioError')}${cooldown ? ` ${t('lexicon.retryIn', { seconds: cooldown })}` : ''}`} /> : null}
    {showDetails && saved.isError ? <View className="gap-2"><AlertBanner message={t('lexicon.savedStateUnknown')} /><Button variant="outline" onPress={() => void saved.refetch()}>{t('lexicon.retrySavedState')}</Button></View> : null}
    {failure ? <AlertBanner message={t(studyErrorKey(failure))} /> : null}
    {pinned && entry.content.examples[0] ? <View className="gap-1">
      <Text selectable>{entry.content.examples[0]}</Text>
      {entry.content.examplesVi?.[0] ? <Text selectable variant="caption">{entry.content.examplesVi[0]}</Text> : null}
    </View> : null}
    {showDetails || pinned ? entry.content.senses.map((sense, index) => {
      const isSaved = saved.savedEntrySenseKeys.has(savedTargetKey(targets[index]));
      const cardId = saved.cardIdByTargetKey?.get(savedTargetKey(targets[index])) ?? null;
      return <View key={index} className="gap-2 border-t border-border py-3">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text variant="caption">{t('guessWord.senseNumber', { number: index + 1 })}</Text>
          <PartOfSpeechBadge pos={sense.pos} />
        </View>
        <Text selectable>{primaryMeaning(sense, i18n.language)}</Text>
        <SaveWordButton key={`${entry.id}:${entry.revision}:${index}:${isSaved}`} item={pinned ? {
          term: entry.term, sourceEntryId: entry.id, senseIndex: index, sourceContextType: 'VOCABULARY',
          sourceContextId: unitId ?? undefined, meaningVi: sense.meaningVi || undefined, definitionEn: sense.definitionEn || undefined,
        } : entrySaveInput(entry, unitId!, index)} saved={isSaved} cardId={cardId} disabled={saved.isLoading || saved.isError} className="min-h-12" onError={setFailure} onSaved={() => setFailure(null)} />
      </View>;
    }) : null}
  </View>;
}
