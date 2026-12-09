import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { FlipCard } from '@/components/study/flip-card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { primaryMeaning } from '../study-presentation';
import type { StudyEntry } from '../study-types';
import { useVocabularyAudio } from '../use-vocabulary-audio';
import { FlashcardAnswer, FlashcardImage, FlashcardWord } from './flashcard-content';

export function VocabularyCardPreview({ entries, unitId, onOpenEntry }: {
  entries: StudyEntry[];
  unitId: string;
  onOpenEntry: (id: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const [position, setPosition] = useState(0);
  const last = Math.max(0, entries.length - 1);
  const index = Math.min(position, last);
  const move = useCallback((direction: -1 | 1) => {
    setPosition(current => Math.max(0, Math.min(last, Math.min(current, last) + direction)));
  }, [last]);
  const entry = entries[index];
  if (!entry) return null;

  return (
    <View className="gap-1">
      <View className="absolute opacity-0" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {entries.slice(index + 1, index + 3).map(next => <FlashcardImage key={next.id} entry={next} />)}
      </View>
      <PreviewCard key={`${entry.id}:${entry.revision}`} entry={entry} unitId={unitId} onSwipe={move} onOpenEntry={onOpenEntry} />
      <View className="flex-row items-center justify-between">
        <IconButton icon={<Icon icon={ChevronLeft} />} accessibilityLabel={t('vocabularyFlashcards.previousCard')}
          disabled={index === 0} onPress={() => move(-1)} />
        <Text variant="caption" numeric accessibilityLiveRegion="polite">{index + 1} / {entries.length}</Text>
        <IconButton icon={<Icon icon={ChevronRight} />} accessibilityLabel={t('vocabularyFlashcards.nextCard')}
          disabled={index === last} onPress={() => move(1)} />
      </View>
      <Text variant="caption" className="text-center">{t('vocabularyFlashcards.previewHint')}</Text>
    </View>
  );
}

function PreviewCard({ entry, unitId, onSwipe, onOpenEntry }: {
  entry: StudyEntry;
  unitId: string;
  onSwipe: (direction: -1 | 1) => void;
  onOpenEntry: (id: string) => void;
}) {
  const { i18n } = useTranslation('mobile');
  const [flipped, setFlipped] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const audio = useVocabularyAudio(entry, true);
  const audioDisabled = useRetryCooldown(audio.error) > 0;
  const senseIndex = entry.content.senses.findIndex(sense => primaryMeaning(sense, i18n.language));
  const flip = useCallback(() => {
    setRevealed(true);
    setFlipped(current => !current);
  }, []);
  const word = { entry, pos: entry.content.senses[senseIndex]?.pos, audio, audioDisabled, disabled: false, onFlip: flip };

  return (
    <FlipCard className="h-96" flipped={flipped} onFlip={flip} onSwipe={onSwipe}
      front={<ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" overScrollMode="never" contentContainerClassName="grow">
        <Pressable testID="preview-front-surface" accessible={false} onPress={flip} className="flex-1 justify-center p-4">
          <FlashcardWord {...word} flipped={false} />
        </Pressable>
      </ScrollView>}
      back={revealed ? <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" overScrollMode="never" contentContainerClassName="grow">
        <Pressable testID="preview-back-surface" accessible={false} onPress={flip} className="flex-1 justify-center gap-2 p-4">
          <FlashcardWord {...word} flipped />
          <FlashcardAnswer entry={entry} unitId={unitId} senseIndex={senseIndex} audio={audio}
            audioDisabled={audioDisabled} disabled={false} onFlip={flip} onOpenEntry={() => onOpenEntry(entry.id)} />
        </Pressable>
      </ScrollView> : null}
    />
  );
}
