import { Pause, Volume2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { partOfSpeechLabel } from '@/components/study/study-badges';
import { PronunciationDisclosure } from './pronunciation-disclosure';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { usePronunciationPlayback } from '../use-pronunciation-playback';
import { useRetryCooldown } from '../use-retry-cooldown';
import { protectedPronunciationEndpoint, recordingAttributionLink } from '../presentation';
import { pronunciationChoices, pronunciationErrorKey } from '../pronunciation-presentation';
import { sourceLabelKey } from '../source-metadata';
import type { LexiconEntry, LexiconRecording } from '../types';

export function LexiconPronunciationSection({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation('mobile');
  const playback = usePronunciationPlayback(entry.id);
  const cooldown = useRetryCooldown(playback.error);
  const { quick, additional, notationOnly } = pronunciationChoices(entry);
  const reading = quick.some(({ variant }) => variant.notation)
    ? undefined
    : entry.pronunciationVariants.find(variant => variant.form === entry.canonicalForm && variant.notation);
  const canPlay = entry.pronunciationVariants.some(variant => variant.recordings.some(recording => protectedPronunciationEndpoint(entry.id, recording)));
  const selectedRecording = entry.pronunciationVariants.flatMap(variant => variant.recordings).find(recording => recording.id === playback.currentId);
  const rights = playback.selected?.descriptor.attribution;
  const openAttribution = (value: string) => {
    const url = recordingAttributionLink(value);
    if (url) void Linking.openURL(url).catch(() => undefined);
  };
  const recordingButton = (recording: LexiconRecording, label: string) => {
    const current = playback.currentId === recording.id;
    return protectedPronunciationEndpoint(entry.id, recording) ? <Button
      variant={current && playback.isPlaying ? 'soft' : 'secondary'}
      size="sm"
      className="min-h-11 max-w-full self-start px-2.5"
      accessibilityLabel={current && playback.isPlaying ? t('lexicon.audioPause') : t('lexicon.playRecording', { region: label })}
      loading={current && playback.isLoading}
      disabled={current && cooldown > 0}
      leftIcon={<Icon icon={current && playback.isPlaying ? Pause : Volume2} size="inline" tone={current && playback.isPlaying ? 'primary' : 'foreground'} />}
      onPress={() => void playback.toggle(recording)}
    >{current && playback.isPlaying ? t('lexicon.audioPause') : label}</Button> : <Text variant="caption">{t('lexicon.noProtectedAudio')}</Text>;
  };
  return (
    <View className="gap-2">
      <Text variant="caption" accessibilityRole="header" className="font-semibold">
        {t('lexicon.pronunciation')}
      </Text>
      {reading?.notation ? (
        <View className="flex-row flex-wrap items-baseline gap-x-2">
          <Text selectable className="shrink font-medium">{reading.notation}</Text>
          {reading.regions.length ? <Text variant="caption">{reading.regions.join(' · ')}</Text> : null}
        </View>
      ) : null}
      {quick.length ? (
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {quick.map(({ region, recording, variant }) => (
            <View key={region} className="max-w-full flex-row items-center gap-2">
              {recordingButton(recording, region)}
              {variant.notation ? <Text selectable className="shrink text-sm font-medium">{variant.notation}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
      {!canPlay ? <Text variant="caption">{t('lexicon.audioUnavailable')}</Text> : null}
      {playback.isLoading ? <Text variant="caption" accessibilityLiveRegion="polite">{t('lexicon.audioPreparing')}</Text> : null}
      {playback.error ? <Text variant="caption" accessibilityLiveRegion="polite">{t(pronunciationErrorKey(playback.error))}{cooldown > 0 ? ` ${t('lexicon.retryIn', { seconds: cooldown })}` : ''}</Text> : null}
      {rights ? <View className="gap-1 border-l-2 border-border pl-3 py-1">
        <Text variant="caption" className="font-semibold">{t('lexicon.recordingSource')}</Text>
        {rights.author ? <Text selectable variant="caption">{rights.author}</Text> : null}
        {rights.credit ? <Text selectable variant="caption">{rights.credit}</Text> : null}
        <Text selectable variant="caption">{rights.licenseName}</Text>
        <View className="flex-row flex-wrap gap-1">
          <Button variant="ghost" size="sm" onPress={() => openAttribution(rights.sourcePage)}>{t('lexicon.recordingSource')}</Button>
          <Button variant="ghost" size="sm" onPress={() => openAttribution(rights.licenseUrl)}>{t('lexicon.recordingLicense')}</Button>
        </View>
      </View> : null}
      {selectedRecording ? <PronunciationDisclosure title={t('lexicon.recordingDetails')}>
        <View className="gap-1">
          {selectedRecording.audioFile ? <Text selectable variant="caption">{selectedRecording.audioFile}</Text> : null}
          {sourceLabelKey(selectedRecording.pronunciationContext.source) ? <Text variant="caption">{t(sourceLabelKey(selectedRecording.pronunciationContext.source)!)}</Text> : null}
          {rights?.sourceRevision ? <Text selectable variant="caption">{t('lexicon.sourceRevision')}: {rights.sourceRevision}</Text> : null}
        </View>
      </PronunciationDisclosure> : null}
      {additional.length || notationOnly.length ? <PronunciationDisclosure title={additional.length ? t('lexicon.additionalRecordings', { count: additional.length }) : t('lexicon.otherReadings')}>
        <View className="gap-3">
          {additional.map(({ recording, variant }, index) => <View key={recording.id} className="gap-1 border-t border-border pt-2">
            {variant.form !== entry.canonicalForm ? <Text className="font-medium">{variant.form}</Text> : null}
            {variant.notation ? <Text selectable className="text-base leading-6">{variant.notation}</Text> : null}
            {variant.usage ? <Text variant="caption">{variant.usage}</Text> : null}
            {variant.scopeStatus === 'EXPLICIT' && variant.partOfSpeech ? <Text variant="caption">{partOfSpeechLabel(t, variant.partOfSpeech)}</Text> : null}
            {recordingButton(recording, recording.regions.join(' · ') || t('lexicon.additionalRecording', { number: index + 1 }))}
          </View>)}
          {notationOnly.map(variant => <View key={variant.id} className="gap-1">
            {variant.form !== entry.canonicalForm ? <Text className="font-medium">{variant.form}</Text> : null}
            {variant.notation ? <Text selectable>{variant.notation}</Text> : null}
            {variant.regions.length ? <Text variant="caption">{variant.regions.join(' · ')}</Text> : null}
            {variant.usage ? <Text variant="caption">{variant.usage}</Text> : null}
            <Text variant="caption">{t('lexicon.noRecording')}</Text>
          </View>)}
        </View>
      </PronunciationDisclosure> : null}
    </View>
  );
}
