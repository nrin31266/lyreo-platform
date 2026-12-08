import * as Haptics from 'expo-haptics';
import { Eye, EyeOff, Pause, RotateCcw, Snail, Delete, Volume2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChoiceRow } from '@/components/study/choice-row';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import type { PracticeFeedback } from '../practice-types';
import { SaveWordButton } from '../save-word-button';
import {
  buildMissingLettersAnswer,
  extractMissingLettersSlots,
  hydrateScrambledIndices,
  joinScrambledLetters,
} from '../study-practice-helpers';
import type { StandardPracticeQuestion } from '../study-practice-types';
import type { StudyEntry } from '../study-types';
import { useVocabularyAudio } from '../use-vocabulary-audio';
import { coreMediaUrl } from './study-shared';

function questionToAudioEntry(q: StandardPracticeQuestion): StudyEntry {
  const entryId = q.entryId;
  return {
    id: entryId,
    position: 0,
    term: q.prompt,
    revision: 0,
    progressStatus: '',
    content: {
      ipaUk: q.ipaUk,
      ipaUs: q.ipaUs,
      senses: [],
      examples: [],
      examplesVi: null,
      collocations: [],
      collocationsVi: null,
      family: [],
      synonyms: [],
      antonyms: [],
      needsReview: null,
      contextNotes: null,
    },
    imageId: q.imageId,
    ukAudioId: q.ukAudioId ?? q.audioId,
    usAudioId: q.usAudioId ?? q.audioId,
    exampleAudioId: null,
    secondExampleAudioId: null,
    imageUrl: q.imageId ? `/api/v1/vocabulary/entries/${entryId}/media/${q.imageId}` : null,
    ukAudioUrl: (q.ukAudioId ?? q.audioId)
      ? `/api/v1/vocabulary/entries/${entryId}/media/${q.ukAudioId ?? q.audioId}`
      : null,
    usAudioUrl: (q.usAudioId ?? q.audioId)
      ? `/api/v1/vocabulary/entries/${entryId}/media/${q.usAudioId ?? q.audioId}`
      : null,
    exampleAudioUrl: null,
    secondExampleAudioUrl: null,
  };
}

export function PracticeQuestionCard({
  question,
  answer,
  feedback,
  disabled,
  onChangeAnswer,
  onSubmitEditing,
}: {
  question: StandardPracticeQuestion;
  answer: string;
  feedback?: PracticeFeedback;
  disabled: boolean;
  onChangeAnswer: (value: string) => void;
  onSubmitEditing?: () => void;
}) {
  const { t } = useTranslation('mobile');
  const [slowMode, setSlowMode] = useState(false);
  const [showHintMeaning, setShowHintMeaning] = useState(false);
  const missingInputRef = useRef<TextInput>(null);

  const audioEntry = useMemo(() => questionToAudioEntry(question), [question]);
  const audio = useVocabularyAudio(audioEntry, true, slowMode ? 0.75 : undefined);
  const autoPlayedRef = useRef<string | null>(null);

  useEffect(() => {
    setShowHintMeaning(false);
    setSlowMode(false);
  }, [question.id]);

  // Auto-play once on entering LISTEN_WRITE when not yet checked.
  useEffect(() => {
    if (
      question.mode === 'LISTEN_WRITE' &&
      !feedback &&
      audio.canPlay &&
      autoPlayedRef.current !== question.id
    ) {
      autoPlayedRef.current = question.id;
      void audio.playPronunciation();
    }
  }, [audio.canPlay, audio.playPronunciation, feedback, question.id, question.mode]);

  useEffect(() => {
    return () => audio.stop();
  }, [audio.stop, question.id]);

  const checked = Boolean(feedback || question.checked);
  const effectiveDisabled = disabled || checked;
  const imagePath = question.imageId
    ? `/api/v1/vocabulary/entries/${question.entryId}/media/${question.imageId}`
    : null;

  const hasAudio = Boolean(question.audioId || question.ukAudioId || question.usAudioId);
  const ipaText = question.ipaUs || question.ipaUk;

  // LETTER_SCRAMBLE state synced with draft answer
  const scrambledLetters = question.scrambledLetters ?? [];
  const [pickedIndices, setPickedIndices] = useState<number[]>(() =>
    hydrateScrambledIndices(answer, scrambledLetters),
  );
  useEffect(() => {
    if (question.mode === 'LETTER_SCRAMBLE') {
      const currentJoined = joinScrambledLetters(pickedIndices, scrambledLetters, question.wordLengths);
      if (currentJoined !== answer) {
        setPickedIndices(hydrateScrambledIndices(answer, scrambledLetters));
      }
    }
  }, [answer, question.id, question.mode]);

  const updateScramble = (nextIndices: number[]) => {
    setPickedIndices(nextIndices);
    onChangeAnswer(joinScrambledLetters(nextIndices, scrambledLetters, question.wordLengths));
  };

  // MISSING_LETTERS helpers
  const maskedTerm = question.maskedTerm ?? '';
  const blankPositions = question.blankPositions ?? [];
  const slotChars = useMemo(
    () => extractMissingLettersSlots(answer, maskedTerm, blankPositions),
    [answer, blankPositions, maskedTerm],
  );
  const missingTextValue = slotChars.join('');

  const handleMissingTextChange = (raw: string) => {
    const cleaned = raw.replace(/\s+/g, '');
    // Support pasting full word or typing blank letters sequentially
    if (cleaned.length === maskedTerm.replace(/\s+/g, '').length && cleaned.length > blankPositions.length) {
      const fullNoSpace = [...maskedTerm];
      let cIdx = 0;
      const extracted: string[] = [];
      for (let i = 0; i < fullNoSpace.length; i++) {
        if (fullNoSpace[i] === ' ') continue;
        const typedCh = cleaned[cIdx] ?? '';
        cIdx += 1;
        if (blankPositions.includes(i)) extracted.push(typedCh);
      }
      onChangeAnswer(buildMissingLettersAnswer(maskedTerm, blankPositions, extracted));
      return;
    }
    const nextSlots = blankPositions.map((_, idx) => cleaned[idx] ?? '');
    onChangeAnswer(buildMissingLettersAnswer(maskedTerm, blankPositions, nextSlots));
  };

  const renderAudioPills = () => {
    if (!hasAudio) return null;
    const hasUk = Boolean(question.ukAudioId);
    const hasUs = Boolean(question.usAudioId);
    if (!hasUk && !hasUs) {
      return (
        <Button
          size="sm"
          variant="outline"
          loading={audio.isLoading}
          leftIcon={<Icon icon={audio.isPlaying ? Pause : Volume2} size="inline" tone="primary" />}
          onPress={() => void audio.playPronunciation()}
        >
          {t('vocabularyPractice.playAudio')}
        </Button>
      );
    }
    return (
      <View className="flex-row flex-wrap gap-2">
        {(['ukAudio', 'usAudio'] as const).map((slot) => {
          const present = slot === 'ukAudio' ? hasUk : hasUs;
          if (!present) return null;
          const label = slot === 'ukAudio' ? 'UK' : 'US';
          const playing = audio.currentSlot === slot && audio.isPlaying;
          const loading = audio.currentSlot === slot && audio.isLoading;
          return (
            <Button
              key={slot}
              size="sm"
              variant="outline"
              loading={loading}
              leftIcon={<Icon icon={playing ? Pause : Volume2} size="inline" tone="primary" />}
              onPress={() => void audio.toggle(slot, true)}
            >
              {label}
            </Button>
          );
        })}
      </View>
    );
  };

  const renderClozeSentence = () => {
    const raw = question.clozeSentence ?? question.prompt;
    const parts = raw.split('_____');
    if (parts.length <= 1) {
      return (
        <Text variant="h3" className="leading-7">
          {raw}
        </Text>
      );
    }
    const displayValue = answer.trim() || '_____';
    return (
      <Text variant="h3" className="leading-8">
        {parts[0]}
        <Text
          className={cn(
            'rounded-md px-2 py-0.5 font-bold',
            feedback
              ? feedback.correct
                ? 'bg-success-subtle text-success-subtle-foreground'
                : 'bg-destructive-subtle text-destructive-subtle-foreground'
              : answer.trim()
                ? 'bg-primary-subtle text-primary-subtle-foreground'
                : 'bg-muted text-muted-foreground',
          )}
        >
          {` ${displayValue} `}
        </Text>
        {parts.slice(1).join('_____')}
      </Text>
    );
  };

  const renderScrambleGroups = () => {
    const lengths =
      question.wordLengths && question.wordLengths.length > 0
        ? question.wordLengths
        : [scrambledLetters.length];
    let slotCursor = 0;
    return (
      <View className="gap-3">
        <View className="flex-row flex-wrap items-center justify-center gap-3 rounded-2xl border border-border bg-surface p-4">
          {lengths.map((len, groupIdx) => {
            const slots = Array.from({ length: len }, (_, offset) => {
              const globalSlot = slotCursor + offset;
              const pickedChipIdx = pickedIndices[globalSlot];
              const letter = pickedChipIdx !== undefined ? scrambledLetters[pickedChipIdx] : null;
              return { globalSlot, letter };
            });
            slotCursor += len;
            return (
              <View key={groupIdx} className="flex-row flex-wrap justify-center gap-1.5">
                {slots.map(({ globalSlot, letter }) => (
                  <Pressable
                    key={globalSlot}
                    disabled={effectiveDisabled || letter === null}
                    onPress={() => {
                      if (letter === null) return;
                      void Haptics.selectionAsync().catch(() => undefined);
                      const next = [...pickedIndices];
                      next.splice(globalSlot, 1);
                      updateScramble(next);
                    }}
                    className={cn(
                      'h-11 min-w-[36px] items-center justify-center rounded-xl border px-2',
                      letter !== null
                        ? 'border-primary bg-primary-subtle'
                        : 'border-dashed border-input bg-background',
                    )}
                  >
                    <Text variant="h3" className="font-bold text-primary-subtle-foreground">
                      {letter ?? ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            );
          })}
        </View>

        <View className="flex-row items-center justify-between gap-2">
          <Text variant="caption" className="text-muted-foreground">
            {t('vocabularyPractice.scrambleTapHint')}
          </Text>
          <View className="flex-row gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={effectiveDisabled || pickedIndices.length === 0}
              leftIcon={<Icon icon={Delete} size="inline" tone="muted" />}
              onPress={() => updateScramble(pickedIndices.slice(0, -1))}
            >
              {t('vocabularyPractice.scrambleUndo')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={effectiveDisabled || pickedIndices.length === 0}
              leftIcon={<Icon icon={RotateCcw} size="inline" tone="muted" />}
              onPress={() => updateScramble([])}
            >
              {t('vocabularyPractice.scrambleClear')}
            </Button>
          </View>
        </View>

        <View className="flex-row flex-wrap justify-center gap-2 pt-1">
          {scrambledLetters.map((letter, idx) => {
            const used = pickedIndices.includes(idx);
            return (
              <Pressable
                key={idx}
                testID={`scramble-chip-${idx}`}
                accessibilityRole="button"
                accessibilityLabel={letter}
                accessibilityState={{ disabled: effectiveDisabled || used }}
                disabled={effectiveDisabled || used}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  updateScramble([...pickedIndices, idx]);
                }}
                className={cn(
                  'h-12 min-w-[44px] items-center justify-center rounded-xl border px-3',
                  used
                    ? 'border-border bg-muted opacity-25'
                    : 'border-border bg-surface-elevated active:opacity-75',
                )}
              >
                <Text variant="h3" className="font-bold">
                  {letter}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  const renderMissingLetters = () => {
    const chars = [...maskedTerm];
    const nextBlankPos = blankPositions.find((pos) => {
      const slotIdx = blankPositions.indexOf(pos);
      return !(slotChars[slotIdx]?.trim());
    });

    return (
      <View className="gap-3">
        <Pressable
          onPress={() => missingInputRef.current?.focus()}
          className="flex-row flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-border bg-surface p-4"
        >
          {chars.map((ch, idx) => {
            if (ch === ' ') {
              return <View key={idx} className="w-3" />;
            }
            const blankIdx = blankPositions.indexOf(idx);
            const isBlank = blankIdx !== -1;
            const filledChar = isBlank ? slotChars[blankIdx] : ch;
            const isActiveSlot = !effectiveDisabled && idx === nextBlankPos;

            return (
              <View
                key={idx}
                className={cn(
                  'h-12 min-w-[34px] items-center justify-center rounded-xl border px-2',
                  isBlank
                    ? isActiveSlot
                      ? 'border-primary bg-primary-subtle'
                      : 'border-input bg-surface-elevated'
                    : 'border-transparent bg-muted',
                )}
              >
                <Text
                  variant="h3"
                  className={cn(
                    'font-bold',
                    isBlank ? 'text-primary-subtle-foreground' : 'text-foreground',
                  )}
                >
                  {filledChar || ''}
                </Text>
              </View>
            );
          })}
        </Pressable>

        <Input
          ref={missingInputRef}
          label={t('vocabularyPractice.missingHint')}
          value={missingTextValue}
          onChangeText={handleMissingTextChange}
          editable={!effectiveDisabled}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          textContentType="none"
          maxLength={Math.max(blankPositions.length, maskedTerm.length)}
          returnKeyType="done"
          onSubmitEditing={onSubmitEditing}
          placeholder={t('vocabularyPractice.typeWordPlaceholder')}
        />
      </View>
    );
  };

  return (
    <View className="gap-4">
      {/* Question Prompt Card */}
      {question.mode === 'LISTEN_WRITE' ? (
        <View className="items-center gap-3 rounded-2xl border border-border bg-surface p-5">
          {question.pos ? <PartOfSpeechBadge pos={question.pos} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('vocabularyPractice.playAudio')}
            onPress={() => void audio.playPronunciation()}
            className="h-20 w-20 items-center justify-center rounded-full bg-primary active:opacity-80"
          >
            <Icon
              icon={audio.isPlaying ? Pause : Volume2}
              size={32}
              tone="primaryForeground"
            />
          </Pressable>
          <View className="flex-row flex-wrap items-center justify-center gap-2">
            {renderAudioPills()}
            <Button
              size="sm"
              variant={slowMode ? 'secondary' : 'outline'}
              leftIcon={<Icon icon={Snail} size="inline" tone={slowMode ? 'primary' : 'muted'} />}
              onPress={() => {
                const next = !slowMode;
                setSlowMode(next);
                audio.setRate(next ? 0.75 : 1);
                void audio.playPronunciation();
              }}
            >
              {t('vocabularyPractice.playSlow')}
            </Button>
          </View>
          {question.secondaryPrompt ? (
            <View className="items-center gap-1.5">
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Icon icon={showHintMeaning ? EyeOff : Eye} size="inline" tone="muted" />}
                onPress={() => setShowHintMeaning((v) => !v)}
              >
                {t(showHintMeaning ? 'vocabularyPractice.hideMeaningHint' : 'vocabularyPractice.showMeaningHint')}
              </Button>
              {showHintMeaning ? (
                <Text variant="body" className="text-center font-medium text-muted-foreground">
                  {question.secondaryPrompt}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : (
        <View className="gap-3 rounded-2xl border border-border bg-surface p-4">
          <View className="flex-row items-start gap-3">
            <View className="min-w-0 flex-1 gap-1.5">
              {question.pos ? <PartOfSpeechBadge pos={question.pos} /> : null}
              {question.mode === 'CONTEXT_CLOZE' ? (
                renderClozeSentence()
              ) : (
                <Text
                  variant={question.mode === 'CHOOSE_MEANING' ? 'display' : 'h2'}
                  selectable
                  accessibilityRole="header"
                >
                  {question.prompt}
                </Text>
              )}
              {question.mode === 'CONTEXT_CLOZE' && question.exampleVi ? (
                <Text variant="caption" className="text-muted-foreground">
                  {question.exampleVi}
                </Text>
              ) : null}
              {question.mode !== 'CONTEXT_CLOZE' &&
              question.secondaryPrompt &&
              question.secondaryPrompt !== question.prompt ? (
                <Text variant="caption" className="text-muted-foreground">
                  {question.secondaryPrompt}
                </Text>
              ) : null}
              {ipaText && question.mode === 'CHOOSE_MEANING' ? (
                <Text variant="caption" className="text-muted-foreground">
                  {ipaText}
                </Text>
              ) : null}
            </View>
            {imagePath ? (
              <AuthImage
                uri={coreMediaUrl(imagePath)}
                cacheKey={`practice-img:${question.entryId}:${question.imageId}`}
                fallbackVariant="cover"
                compactFallback
                contentFit="contain"
                className="rounded-xl"
                style={{ width: 68, height: 68 }}
              />
            ) : null}
          </View>

          {question.mode === 'CONTEXT_CLOZE' && question.secondaryPrompt ? (
            <View className="items-start gap-1">
              <Button
                size="sm"
                variant="ghost"
                leftIcon={<Icon icon={showHintMeaning ? EyeOff : Eye} size="inline" tone="muted" />}
                onPress={() => setShowHintMeaning((v) => !v)}
              >
                {t(showHintMeaning ? 'vocabularyPractice.hideMeaningHint' : 'vocabularyPractice.showMeaningHint')}
              </Button>
              {showHintMeaning ? (
                <Text variant="caption" className="text-muted-foreground">
                  {question.secondaryPrompt}
                </Text>
              ) : null}
            </View>
          ) : null}

          {question.mode !== 'CHOOSE_WORD' && question.mode !== 'CONTEXT_CLOZE'
            ? renderAudioPills()
            : null}
        </View>
      )}

      {/* Interactive Input Surface per Mode */}
      {(question.mode === 'CHOOSE_MEANING' || question.mode === 'CHOOSE_WORD') && question.options ? (
        <View className="gap-2.5">
          {question.options.map((opt) => {
            const isSelected = answer === opt.key;
            let rowState: 'default' | 'correct' | 'wrong' = 'default';
            if (feedback) {
              if (opt.key === feedback.correctAnswer) rowState = 'correct';
              else if (isSelected && !feedback.correct) rowState = 'wrong';
            }
            return (
              <ChoiceRow
                key={opt.key}
                marker={opt.key}
                label={opt.text}
                selected={isSelected}
                state={rowState}
                disabled={effectiveDisabled}
                onPress={() => {
                  void Haptics.selectionAsync().catch(() => undefined);
                  onChangeAnswer(opt.key);
                }}
              />
            );
          })}
        </View>
      ) : null}

      {question.mode === 'LETTER_SCRAMBLE' ? renderScrambleGroups() : null}

      {question.mode === 'MISSING_LETTERS' ? renderMissingLetters() : null}

      {(question.mode === 'LISTEN_WRITE' || question.mode === 'CONTEXT_CLOZE') ? (
        <Input
          label={t('guessWord.answerLabel')}
          placeholder={t(
            question.mode === 'CONTEXT_CLOZE'
              ? 'vocabularyPractice.clozePlaceholder'
              : 'vocabularyPractice.typeWordPlaceholder',
          )}
          value={answer}
          onChangeText={onChangeAnswer}
          editable={!effectiveDisabled}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          textContentType="none"
          maxLength={500}
          returnKeyType="done"
          onSubmitEditing={onSubmitEditing}
        />
      ) : null}

      {/* In-situ Checked Feedback */}
      {feedback ? (
        <View className="gap-2.5 rounded-2xl border border-border bg-surface p-3.5" testID="practice-question-feedback">
          <AlertBanner
            tone={feedback.correct ? 'success' : feedback.gaveUp ? 'warning' : 'error'}
            message={t(
              feedback.correct
                ? 'vocabularyPractice.correctBadge'
                : feedback.gaveUp
                  ? 'vocabularyPractice.gaveUpBadge'
                  : 'vocabularyPractice.wrongBadge',
            )}
          />
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="h3" className="font-bold" selectable>
                {feedback.baseTerm || feedback.correctAnswer}
              </Text>
              {feedback.learnerAnswer && !feedback.correct ? (
                <Text variant="caption" className="text-muted-foreground">
                  {t('vocabularyPractice.yourAnswerWas', { answer: feedback.learnerAnswer })}
                </Text>
              ) : null}
            </View>
            <SaveWordButton
              item={{
                sourceEntryId: question.entryId,
                senseIndex: 0,
                sourceContextType: 'VOCABULARY',
                ...(question.unitId ? { sourceContextId: question.unitId } : {}),
                term: feedback.baseTerm || question.prompt,
                ...(question.pos ? { partOfSpeech: question.pos } : {}),
                ...(question.secondaryPrompt ? { meaningVi: question.secondaryPrompt } : {}),
              }}
              size="sm"
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
