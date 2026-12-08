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
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { getVocabularyUnit } from '../study-api';
import { entrySaveInput, primaryMeaning, protectedEntryMedia, studyErrorKey } from '../study-presentation';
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
  const source = useQuery({ queryKey: queryKeys.vocabulary.unit(feedback.unitId ?? ''), enabled: Boolean(feedback.unitId) && allowed,
    queryFn: ({ signal }) => getVocabularyUnit(client, feedback.unitId!, signal), retry: false, staleTime: 0, refetchOnMount: 'always' });
  const access = useStudyAccess(source.data);
  if (!allowed) return null;
  if (!feedback.unitId) return <Text>{t('guessWord.sourceUnavailable')}</Text>;
  if (source.isError) return <StudyFailure error={source.error} onRetry={() => void source.refetch()} />;
  if (access.blocked) return <StudyAccessBlocked access={access} />;
  if (!source.data || source.isFetching) return <StudyLoading />;
  const entry = source.data.id === feedback.unitId ? source.data.entries.find(e => e.id === feedback.entryId) : null;
  if (!entry) return <Text>{t('guessWord.sourceUnavailable')}</Text>;
  return <View className="gap-3">{showDetails ? <Text variant="caption">{t('guessWord.currentSource')}</Text> : null}
    <RevealedEntry key={`${entry.id}:${entry.revision}`} entry={entry} unitId={feedback.unitId} allowed={allowed} showDetails={showDetails}
      claimAutoplay={() => Boolean(claimAutoplay?.()) && entry.term.normalize('NFKC') === feedback.baseTerm.normalize('NFKC')} />
  </View>;
}
function RevealedEntry({ entry, unitId, allowed, showDetails, claimAutoplay }: { entry: StudyEntry; unitId: string; allowed: boolean; showDetails: boolean; claimAutoplay?: () => boolean }) {
  const { t, i18n } = useTranslation('mobile'), audio = useVocabularyAudio(entry, allowed), cooldown = useRetryCooldown(audio.error);
  const [failure, setFailure] = useState<unknown>(null);
  const targets = useMemo<SavedVocabularyTarget[]>(() => entry.content.senses.map((_, senseIndex) => ({ type: 'ENTRY_SENSE', sourceEntryId: entry.id, senseIndex })), [entry]);
  const saved = useSavedVocabularyStatus(showDetails ? targets : []);
  useEffect(() => {
    // Expo Router's useFocusEffect may initialize after this component's first passive effect.
    // Do not consume the screen-owned intent until the actual player focus guard is ready.
    if (allowed && audio.canPlay && claimAutoplay?.()) void audio.playPronunciation();
  }, [allowed, audio.canPlay, audio.playPronunciation, claimAutoplay]);
  return <View className="gap-3">
    {showDetails ? <Text variant="h2" selectable>{entry.term}</Text> : null}
    <View className="flex-row flex-wrap gap-3">{(['ukAudio', 'usAudio'] as const).map(slot => {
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
    {showDetails ? entry.content.senses.map((sense, index) => {
      const isSaved = saved.savedEntrySenseKeys.has(savedTargetKey(targets[index]));
      const cardId = saved.cardIdByTargetKey?.get(savedTargetKey(targets[index])) ?? null;
      return <View key={index} className="gap-2 border-t border-border py-3">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text variant="caption">{t('guessWord.senseNumber', { number: index + 1 })}</Text>
          <PartOfSpeechBadge pos={sense.pos} />
        </View>
        <Text selectable>{primaryMeaning(sense, i18n.language)}</Text>
        <SaveWordButton key={`${entry.id}:${entry.revision}:${index}:${isSaved}`} item={entrySaveInput(entry, unitId, index)} saved={isSaved} cardId={cardId} disabled={saved.isLoading || saved.isError} className="min-h-12" onError={setFailure} onSaved={() => setFailure(null)} />
      </View>;
    }) : null}
  </View>;
}
