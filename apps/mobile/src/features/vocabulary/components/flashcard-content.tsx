import { Image } from 'expo-image';
import { ArrowLeftRight, BookOpen, Link2, Pause, Volume2, VolumeX } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { savedTargetKey, type SavedVocabularyTarget } from '../saved-vocabulary-api';
import { SaveWordButton } from '../save-word-button';
import { entrySaveInput, primaryMeaning, protectedEntryMedia, studyErrorKey } from '../study-presentation';
import type { EntryAudioSlot, StudyEntry } from '../study-types';
import { useSavedVocabularyStatus } from '../use-saved-vocabulary-status';
import type { useVocabularyAudio } from '../use-vocabulary-audio';
import { useWarmFlashcardImage } from '../use-flashcard-warmup';
import { coreMediaUrl } from './study-shared';

type Audio = ReturnType<typeof useVocabularyAudio>;

export function FlashcardImage({ entry, size = 88 }: { entry: StudyEntry; size?: number }) {
  const uri = coreMediaUrl(protectedEntryMedia(entry, 'image'));
  const warmImage = useWarmFlashcardImage(entry);
  if (uri && warmImage.uri) return <Image source={{ uri: warmImage.uri }} onError={warmImage.onError}
    recyclingKey={entry.imageId} cachePolicy="none" contentFit="contain"
    style={{ width: size, height: size, borderRadius: 12 }} importantForAccessibility="no" />;
  return uri ? <AuthImage uri={uri} cacheKey={`vocabulary-entry:${entry.id}:${entry.revision}:${entry.imageId}`}
    cachePolicy="memory-disk" transition={0} fallbackVariant="cover" compactFallback contentFit="contain"
    className="rounded-xl" style={{ width: size, height: size }} /> : null;
}

export function SrsStateBadge({ state }: { state: string | null }) {
  const { t } = useTranslation('mobile');
  if (state !== 'NEW' && state !== 'DUE' && state !== 'LEARNING' && state !== 'MASTERED') return null;
  return <Badge label={t(`vocabularyCollections.srsBadge.${state}`)}
    tone={state === 'DUE' ? 'warning' : state === 'MASTERED' ? 'success' : 'outline'} />;
}

function AudioControl({ slot, label, text, audio, disabled, pillTone }: {
  slot: EntryAudioSlot;
  label: string;
  text?: string;
  audio: Audio;
  disabled: boolean;
  pillTone?: 'us' | 'uk' | 'neutral';
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const selected = audio.currentSlot === slot;
  const busy = selected && audio.isLoading;
  const playing = selected && audio.isPlaying;
  const isUk = pillTone === 'uk';
  const isUs = pillTone === 'us';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(playing ? 'vocabularyStudy.pause' : 'vocabularyStudy.listen', { label })}
      accessibilityHint={audio.error ? t('vocabularyStudy.audioError') : undefined}
      accessibilityState={{ busy, disabled: disabled || busy }}
      disabled={disabled || busy}
      className={cn(
        'min-h-10 min-w-10 max-w-full flex-row items-center justify-center gap-1.5 rounded-full border px-3 py-1.5 active:opacity-80',
        audio.error
          ? 'border-destructive/30 bg-destructive-subtle/60'
          : isUs
            ? 'border-primary/25 bg-primary-subtle'
            : isUk
              ? 'border-destructive/20 bg-destructive-subtle/50'
              : 'border-border/70 bg-surface',
      )}
      onPress={() => void audio.toggle(slot)}
    >
      <View className="h-4 w-4 items-center justify-center" importantForAccessibility="no-hide-descendants">
        {busy ? <ActivityIndicator size="small" color={isUk ? colors.destructive : colors.primary} /> :
          <Icon
            icon={playing ? Pause : audio.error ? VolumeX : Volume2}
            size="inline"
            tone={audio.error || isUk ? 'destructive' : 'primary'}
          />}
      </View>
      {text ? (
        <Text
          variant="caption"
          className={cn(
            'shrink font-semibold',
            audio.error || isUk ? 'text-destructive' : isUs ? 'text-primary-subtle-foreground' : 'text-foreground',
          )}
        >
          {text}
        </Text>
      ) : null}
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
  const primaryIpa = ipaUs && ipaUk === ipaUs ? ipaUs : ipaUs ?? ipaUk;

  return (
    <View className="items-center gap-2.5">
      <Pressable className="min-h-12 w-full items-center justify-center gap-2" accessibilityRole="button"
        accessibilityLabel={`${entry.term}. ${t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}`}
        disabled={disabled} onPress={onFlip}>
        <View className="flex-row flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <Text variant={flipped ? 'h2' : 'display'} className="shrink text-center text-foreground">{entry.term}</Text>
          {!flipped ? <PartOfSpeechBadge pos={pos} className="self-center" /> : null}
        </View>
        {primaryIpa ? (
          <Text variant="body" className="text-center text-sm font-medium text-primary" selectable>
            {primaryIpa}
          </Text>
        ) : null}
        {!flipped ? <FlashcardImage entry={entry} size={88} /> : null}
      </Pressable>
      <View className="flex-row flex-wrap items-center justify-center gap-2">
        {(['usAudio', 'ukAudio'] as const).map(slot => {
          const label = slot === 'ukAudio' ? 'UK' : 'US';
          const ipa = slot === 'ukAudio' ? ipaUk : ipaUs;
          const recording = protectedEntryMedia(entry, slot);
          const showSeparateIpa = Boolean(ipa && ipa !== primaryIpa);
          const text = showSeparateIpa ? `${label} ${ipa}` : label;
          if (recording) {
            return (
              <AudioControl
                key={slot}
                slot={slot}
                label={label}
                text={text}
                pillTone={slot === 'ukAudio' ? 'uk' : 'us'}
                audio={audio}
                disabled={audioDisabled}
              />
            );
          }
          return showSeparateIpa ? <Text key={slot} variant="caption" className="py-1 text-muted-foreground" selectable>{text}</Text> : null;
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
  const collocations = entry.content.collocations.filter((c) => c.trim()).slice(0, 2);
  const synonyms = entry.content.synonyms.filter((s) => s.trim()).slice(0, 4);

  return (
    <View className="gap-3 border-t border-border/70 pt-3">
      {/* Section 1: NGHĨA */}
      <View className="items-center gap-1.5">
        <View className="flex-row items-center gap-1">
          <Icon icon={BookOpen} size="inline" tone="muted" accessible={false} />
          <Text variant="caption" className="font-semibold text-muted-foreground">
            {t('vocabularyFlashcards.sectionMeaning')}
          </Text>
        </View>
        <Pressable accessible={false} disabled={disabled} onPress={onFlip} className="items-center gap-1">
          <View className="flex-row flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5">
            {sense?.pos ? <Text className="text-base font-semibold text-primary">{`(${sense.pos})`}</Text> : null}
            <Text variant="h2" className="text-center leading-7">{meaning ?? ''}</Text>
          </View>
          {secondary && secondary !== meaning ? (
            <Text className="text-center text-sm text-muted-foreground">{secondary}</Text>
          ) : null}
        </Pressable>
        {example ? (
          <View className="mt-1 w-full items-center gap-1.5">
            <Pressable accessible={false} disabled={disabled} onPress={onFlip} className="items-center gap-0.5 px-1">
              <Text className="text-center text-sm italic text-foreground">{example}</Text>
              {exampleVi && exampleVi !== example ? (
                <Text variant="caption" className="text-center text-muted-foreground">{exampleVi}</Text>
              ) : null}
            </Pressable>
            {exampleSlot && protectedEntryMedia(entry, exampleSlot) ? (
              <AudioControl slot={exampleSlot} label={t('vocabularyStudy.exampleNumber', { number: exampleIndex + 1 })}
                audio={audio} disabled={audioDisabled} pillTone="neutral" />
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Section 2: CỤM TỪ */}
      {collocations.length > 0 ? (
        <View className="items-center gap-1">
          <View className="flex-row items-center gap-1">
            <Icon icon={Link2} size="inline" tone="muted" accessible={false} />
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {t('vocabularyFlashcards.sectionCollocations')}
            </Text>
          </View>
          {collocations.map((col, idx) => {
            const colVi = entry.content.collocationsVi?.[idx];
            return (
              <Text key={`${col}-${idx}`} selectable className="text-center text-sm">
                <Text className="font-semibold text-foreground">{col}</Text>
                {colVi ? <Text className="text-muted-foreground">{`: ${colVi}`}</Text> : null}
              </Text>
            );
          })}
        </View>
      ) : null}

      {/* Section 3: ĐỒNG NGHĨA */}
      {synonyms.length > 0 ? (
        <View className="items-center gap-1.5">
          <View className="flex-row items-center gap-1">
            <Icon icon={ArrowLeftRight} size="inline" tone="muted" accessible={false} />
            <Text variant="caption" className="font-semibold text-muted-foreground">
              {t('vocabularyFlashcards.sectionSynonyms')}
            </Text>
          </View>
          <View className="flex-row flex-wrap justify-center gap-1.5">
            {synonyms.map((syn, idx) => (
              <View key={`${syn}-${idx}`} className="rounded-full bg-primary-subtle px-2.5 py-0.5">
                <Text variant="caption" className="font-medium text-primary-subtle-foreground">
                  {syn}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View className="flex-row items-center justify-between pt-0.5">
        {entry.content.senses.length > 1 ? (
          <Badge tone="outline" label={t('vocabularyFlashcards.moreSenses', { count: entry.content.senses.length - 1 })} />
        ) : <View />}
        <View className="flex-row items-center gap-1">
          {sense ? <SaveWordButton controlled item={entrySaveInput(entry, unitId, senseIndex)}
            cardId={target[0] ? (saved.cardIdByTargetKey?.get(savedTargetKey(target[0])) ?? null) : null}
            disabled={disabled || saved.isLoading || saved.isError}
            onError={setSaveError} onSaved={() => setSaveError(null)} saved={isSaved} variant="ghost" iconOnly /> : null}
          <IconButton icon={<Icon icon={BookOpen} size="inline" tone="muted" />} accessibilityLabel={t('vocabularyFlashcards.openEntry')} disabled={disabled} onPress={onOpenEntry} />
        </View>
      </View>
      {saveError ? <AlertBanner message={t(studyErrorKey(saveError))} /> : null}
    </View>
  );
}
