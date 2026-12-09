import { BookOpen, Pause, Volume2, VolumeX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { AuthImage } from '@/media/auth-image';
import { savedTargetKey, type SavedVocabularyTarget } from '../saved-vocabulary-api';
import { SaveWordButton } from '../save-word-button';
import { entrySaveInput, primaryMeaning, protectedEntryMedia, studyErrorKey } from '../study-presentation';
import type { EntryAudioSlot, StudyEntry } from '../study-types';
import { useSavedVocabularyStatus } from '../use-saved-vocabulary-status';
import type { useVocabularyAudio } from '../use-vocabulary-audio';
import { coreMediaUrl } from './study-shared';

type Audio = ReturnType<typeof useVocabularyAudio>;

export function FlashcardImage({ entry }: { entry: StudyEntry }) {
  const uri = coreMediaUrl(protectedEntryMedia(entry, 'image'));
  return uri ? <AuthImage uri={uri} cacheKey={`vocabulary-entry:${entry.id}:${entry.revision}:${entry.imageId}`}
    cachePolicy="memory-disk" fallbackVariant="cover" compactFallback contentFit="contain"
    className="rounded-md" style={{ width: 80, height: 80 }} /> : null;
}

function AudioControl({ slot, label, text, audio, disabled }: {
  slot: EntryAudioSlot;
  label: string;
  text?: string;
  audio: Audio;
  disabled: boolean;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const selected = audio.currentSlot === slot;
  const busy = selected && audio.isLoading;
  const playing = selected && audio.isPlaying;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(playing ? 'vocabularyStudy.pause' : 'vocabularyStudy.listen', { label })}
      accessibilityHint={audio.error ? t('vocabularyStudy.audioError') : undefined}
      accessibilityState={{ busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      className="min-h-12 min-w-12 max-w-full flex-row items-center justify-center gap-1 rounded-md px-1.5 active:bg-muted"
      onPress={() => void audio.toggle(slot)}
    >
      {text ? <Text variant="caption" className="shrink">{text}</Text> : null}
      <View className="h-5 w-5 items-center justify-center" importantForAccessibility="no-hide-descendants">
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> :
          <Icon icon={playing ? Pause : audio.error ? VolumeX : Volume2} size="inline" tone={audio.error ? 'destructive' : 'primary'} />}
      </View>
    </Pressable>
  );
}

export function FlashcardWord({ entry, pos, audio, audioDisabled, flipped, disabled, onFlip }: {
  entry: StudyEntry;
  pos?: string;
  audio: Audio;
  audioDisabled: boolean;
  flipped: boolean;
  disabled: boolean;
  onFlip: () => void;
}) {
  const { t } = useTranslation('mobile');
  const { ipaUk, ipaUs } = entry.content;
  const sharedIpa = ipaUk && ipaUk === ipaUs ? ipaUk : null;

  return (
    <View className="items-center gap-1">
      <Pressable className="min-h-12 w-full items-center justify-center gap-2" accessibilityRole="button"
        accessibilityLabel={`${entry.term}. ${t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}`}
        disabled={disabled} onPress={onFlip}>
        {!flipped ? <FlashcardImage entry={entry} /> : null}
        <View className="flex-row flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <Text variant={flipped ? 'h2' : 'display'} className="shrink text-center">{entry.term}</Text>
          <PartOfSpeechBadge pos={pos} className="self-center" />
        </View>
      </Pressable>
      <View className="flex-row flex-wrap items-center justify-center gap-x-2">
        {sharedIpa ? <Text variant="caption" selectable>{sharedIpa}</Text> : null}
        {(['ukAudio', 'usAudio'] as const).map(slot => {
          const label = slot === 'ukAudio' ? 'UK' : 'US';
          const ipa = slot === 'ukAudio' ? ipaUk : ipaUs;
          const recording = protectedEntryMedia(entry, slot);
          const text = !sharedIpa && ipa ? `${label} ${ipa}` : label;
          if (recording) return <AudioControl key={slot} slot={slot} label={label} text={text} audio={audio} disabled={audioDisabled} />;
          return !sharedIpa && ipa ? <Text key={slot} variant="caption" className="py-1" selectable>{text}</Text> : null;
        })}
      </View>
    </View>
  );
}

export function FlashcardAnswer({ entry, unitId, senseIndex, audio, audioDisabled, disabled, onOpenEntry, onFlip }: {
  entry: StudyEntry;
  unitId: string;
  senseIndex: number;
  audio: Audio;
  audioDisabled: boolean;
  disabled: boolean;
  onOpenEntry: () => void;
  onFlip: () => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const [saveError, setSaveError] = useState<unknown>(null);
  const sense = entry.content.senses[senseIndex];
  const target = useMemo<SavedVocabularyTarget[]>(() => senseIndex < 0 ? [] :
    [{ type: 'ENTRY_SENSE', sourceEntryId: entry.id, senseIndex }], [entry.id, senseIndex]);
  const saved = useSavedVocabularyStatus(target);
  const isSaved = target[0] ? saved.savedEntrySenseKeys.has(savedTargetKey(target[0])) : false;
  const meaning = primaryMeaning(sense, i18n.language);
  const secondary = i18n.language.startsWith('vi') ? sense?.definitionEn : sense?.meaningVi;
  const exampleIndex = entry.content.examples.findIndex(example => example.trim());
  const example = entry.content.examples[exampleIndex];
  const exampleVi = entry.content.examplesVi?.[exampleIndex];
  const exampleSlot = exampleIndex === 0 ? 'exampleAudio' : exampleIndex === 1 ? 'secondExampleAudio' : null;

  return (
    <View className="gap-2 border-t border-border pt-2">
      <Pressable accessible={false} disabled={disabled} onPress={onFlip} className="gap-1">
        {meaning ? <Text variant="h2">{meaning}</Text> : null}
        {secondary && secondary !== meaning ? <Text className="text-sm text-muted-foreground">{secondary}</Text> : null}
      </Pressable>
      {example ? (
        <View className="flex-row items-center gap-2 rounded-md bg-surface px-3 py-2">
          <Pressable accessible={false} disabled={disabled} onPress={onFlip} className="min-w-0 flex-1 gap-1">
            <Text className="text-sm font-medium">{example}</Text>
            {exampleVi && exampleVi !== example ? <Text variant="caption">{exampleVi}</Text> : null}
          </Pressable>
          {exampleSlot && protectedEntryMedia(entry, exampleSlot) ? (
            <AudioControl slot={exampleSlot} label={t('vocabularyStudy.exampleNumber', { number: exampleIndex + 1 })}
              audio={audio} disabled={audioDisabled} />
          ) : null}
        </View>
      ) : null}
      <View className="flex-row justify-end">
        {sense ? <SaveWordButton item={entrySaveInput(entry, unitId, senseIndex)}
          cardId={target[0] ? (saved.cardIdByTargetKey?.get(savedTargetKey(target[0])) ?? null) : null}
          disabled={disabled || saved.isLoading || saved.isError}
          onError={setSaveError} onSaved={() => setSaveError(null)} saved={isSaved} variant="ghost" iconOnly /> : null}
        <IconButton icon={<Icon icon={BookOpen} size="inline" tone="muted" />} accessibilityLabel={t('vocabularyFlashcards.openEntry')} disabled={disabled} onPress={onOpenEntry} />
      </View>
      {saveError ? <AlertBanner message={t(studyErrorKey(saveError))} /> : null}
    </View>
  );
}
