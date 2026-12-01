import { useState } from 'react';
import { Pause, Volume2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, View } from 'react-native';
import { PronunciationDisclosure } from './pronunciation-disclosure';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { Icon } from '@/components/ui/icon';
import { ApiError } from '@/api/errors';
import { usePronunciationPlayback } from '../use-pronunciation-playback';
import { useRetryCooldown } from '../use-retry-cooldown';
import { protectedPronunciationEndpoint, recordingAttributionLink } from '../presentation';
import type { LexiconEntry } from '../types';

export function LexiconPronunciationSection({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation('mobile');
  return <PronunciationDisclosure title={t('lexicon.pronunciation')}><PronunciationContent entry={entry} /></PronunciationDisclosure>;
}

function PronunciationContent({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation('mobile');
  const [expanded, setExpanded] = useState(false);
  const variants = entry.pronunciationVariants;
  const playback = usePronunciationPlayback(entry.id);
  const cooldown = useRetryCooldown(playback.error);
  const canPlay = variants.some(variant => variant.recordings.some(recording => protectedPronunciationEndpoint(entry.id, recording)));
  const openAttribution = (value: string) => {
    const url = recordingAttributionLink(value);
    if (url) void Linking.openURL(url).catch(() => undefined);
  };
  return (
      <View className="gap-3">
      {variants.length ? variants.slice(0, expanded ? undefined : 3).map(variant => (
        <View key={variant.id} className="gap-2 border-t border-border pt-3">
          {variant.form !== entry.canonicalForm ? <Text className="font-semibold">{variant.form}</Text> : null}
          {variant.notation ? <Text selectable className="text-lg leading-7">{variant.notation}</Text> : <Text variant="caption">{t('lexicon.noNotation')}</Text>}
          <View className="flex-row flex-wrap gap-1.5">
            {variant.notationSystem ? <Badge label={variant.notationSystem} tone="outline" /> : null}
            {variant.regions.length ? variant.regions.map(region => <Badge key={region} label={region} tone="primary" />) : <Badge label={t('lexicon.unspecifiedRegion')} />}
          </View>
          {variant.usage ? <Text variant="caption">{variant.usage}</Text> : null}
          {variant.scopeStatus === 'EXPLICIT' && variant.partOfSpeech ? <Text variant="caption">{t(`lexicon.pos.${variant.partOfSpeech}`, { defaultValue: variant.partOfSpeech })}</Text> : null}
          {variant.recordings.length ? <PronunciationDisclosure title={t('lexicon.recordingCount', { count: variant.recordings.length })}>
            <View className="gap-3 pt-1">
              {variant.recordings.map(recording => (
                <View key={recording.id} className="gap-1">
                  <Text variant="caption" className="font-semibold">{recording.regions.join(' · ') || t('lexicon.unspecifiedRegion')}</Text>
                  {recording.audioFile ? <Text selectable variant="caption">{recording.audioFile}</Text> : null}
                  {typeof recording.pronunciationContext.source === 'string' ? <Text variant="caption">{recording.pronunciationContext.source}</Text> : null}
                  {protectedPronunciationEndpoint(entry.id, recording) ? <Button
                    variant="outline" className="min-h-11 self-start"
                    accessibilityLabel={playback.currentId === recording.id && playback.isPlaying ? t('lexicon.audioPause') : t('lexicon.playRecording', { region: recording.regions.join(' · ') || t('lexicon.unspecifiedRegion'), file: recording.audioFile || '' })}
                    loading={playback.currentId === recording.id && playback.isLoading}
                    disabled={playback.currentId === recording.id && cooldown > 0}
                    leftIcon={<Icon icon={playback.currentId === recording.id && playback.isPlaying ? Pause : Volume2} size={18} />}
                    onPress={() => void playback.toggle(recording)}
                  >{playback.currentId === recording.id && playback.isLoading ? t('lexicon.audioPreparing') : playback.currentId === recording.id && playback.isPlaying ? t('lexicon.audioPause') : t('lexicon.audioPlay')}</Button> : <Text variant="caption">{t('lexicon.noProtectedAudio')}</Text>}
                  {playback.currentId === recording.id && playback.error ? <Text variant="caption" accessibilityLiveRegion="polite">{t(playback.error instanceof ApiError && playback.error.status === 404 ? 'lexicon.audioMissing' : 'lexicon.audioError')}{cooldown > 0 ? ` ${t('lexicon.retryIn', { seconds: cooldown })}` : ''}</Text> : null}
                  {playback.selected?.id === recording.id && playback.selected.descriptor.attribution ? <View className="gap-1 pt-1">
                    <Text selectable variant="caption">{playback.selected.descriptor.attribution.author}</Text>
                    {playback.selected.descriptor.attribution.credit ? <Text selectable variant="caption">{playback.selected.descriptor.attribution.credit}</Text> : null}
                    <Text selectable variant="caption">{playback.selected.descriptor.attribution.licenseName}</Text>
                    <View className="flex-row flex-wrap gap-1">
                      <Button variant="ghost" onPress={() => openAttribution(playback.selected!.descriptor.attribution!.sourcePage)}>{t('lexicon.recordingSource')}</Button>
                      <Button variant="ghost" onPress={() => openAttribution(playback.selected!.descriptor.attribution!.licenseUrl)}>{t('lexicon.recordingLicense')}</Button>
                    </View>
                  </View> : null}
                </View>
              ))}
            </View>
          </PronunciationDisclosure> : <Text variant="caption">{t('lexicon.noRecording')}</Text>}
        </View>
      )) : <Text className="text-muted-foreground">{t('lexicon.noPronunciation')}</Text>}
      {variants.length > 3 ? <Button variant="ghost" className="min-h-12" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}>{expanded ? t('lexicon.showLess') : t('lexicon.morePronunciations', { count: variants.length - 3 })}</Button> : null}
      {!canPlay ? <AlertBanner message={t('lexicon.audioUnavailable')} /> : null}
      </View>
  );
}
