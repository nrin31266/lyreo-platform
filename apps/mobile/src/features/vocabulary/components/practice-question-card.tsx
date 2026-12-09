import * as Haptics from 'expo-haptics';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { CheckCircle2, CircleAlert, Eye, EyeOff, Pause, RotateCcw, Snail, Delete, Volume2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChoiceRow } from '@/components/study/choice-row';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import type { PracticeFeedback, PracticeReveal } from '../practice-types';
import { getVocabularyUnit } from '../study-api';
import { SaveWordButton } from '../save-word-button';
import {
  buildMissingLettersAnswer,
  extractMissingLettersSlots,
  hydrateScrambledIndices,
  joinScrambledLetters,
  practiceCharacterTone,
  resolveOptionDisplay,
  resolvePracticeMeaning,
} from '../study-practice-helpers';
import type { StandardPracticeQuestion } from '../study-practice-types';
import type { StudyEntry } from '../study-types';
import { PRACTICE_MODE_META } from './practice-mode-meta';
import { useVocabularyAudio } from '../use-vocabulary-audio';
import { protectedEntryMedia, revealAudioAssetId } from '../study-presentation';
import { coreMediaUrl } from './study-shared';

function questionToAudioEntry(q: StandardPracticeQuestion, feedback?: PracticeReveal): StudyEntry {
  const entryId = q.entryId;
  const ukAudioId = revealAudioAssetId(entryId, feedback?.ukAudioUrl) ?? q.ukAudioId ?? q.audioId;
  const usAudioId = revealAudioAssetId(entryId, feedback?.usAudioUrl) ?? q.usAudioId ?? q.audioId;
  return {
    id: entryId,
    position: 0,
    term: q.prompt,
    revision: 0,
    progressStatus: '',
    content: {
      ipaUk: feedback?.ipaUk ?? q.ipaUk,
      ipaUs: feedback?.ipaUs ?? q.ipaUs,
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
    ukAudioId,
    usAudioId,
    exampleAudioId: null,
    secondExampleAudioId: null,
    imageUrl: q.imageId ? `/api/v1/vocabulary/entries/${entryId}/media/${q.imageId}` : null,
    ukAudioUrl: ukAudioId ? `/api/v1/vocabulary/entries/${entryId}/media/${ukAudioId}` : null,
    usAudioUrl: usAudioId ? `/api/v1/vocabulary/entries/${entryId}/media/${usAudioId}` : null,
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
  onSelectOption,
  onSubmitEditing,
  showMode = false,
  autoPlayAudio = true,
}: {
  question: StandardPracticeQuestion;
  answer: string;
  feedback?: PracticeFeedback;
  disabled: boolean;
  onChangeAnswer: (value: string) => void;
  onSelectOption?: (optionKey: string) => void;
  onSubmitEditing?: () => void;
  showMode?: boolean;
  autoPlayAudio?: boolean;
}) {
  const { t } = useTranslation('mobile');
  const { preferences } = useLearnerPreferences();
  const client = useApiClient();
  const ukFirst = preferences.preferredAccent?.toUpperCase() === 'UK';
  const mode = PRACTICE_MODE_META[question.mode];
  const [slowMode, setSlowMode] = useState(false);
  const [showHintMeaning, setShowHintMeaning] = useState(false);
  const missingInputRef = useRef<TextInput>(null);
  const [missingSelection, setMissingSelection] = useState<{ start: number; end: number }>();
  const [pasteFullWord, setPasteFullWord] = useState(false);
  const [slowPending, setSlowPending] = useState(false);

  const unitId = feedback?.unitId ?? question.unitId;
  const source = useQuery({
    queryKey: queryKeys.vocabulary.unit(unitId ?? ''),
    enabled: Boolean(feedback && unitId && !feedback.ipaUk && !feedback.ipaUs && !feedback.example && !feedback.meaningVi),
    queryFn: ({ signal }) => getVocabularyUnit(client, unitId!, signal),
    staleTime: 5 * 60_000,
  });
  const entry = feedback ? source.data?.entries.find((item) => item.id === question.entryId && item.term === feedback.baseTerm) : undefined;
  const reveal = useMemo<PracticeReveal>(() => ({
    ipaUk: feedback?.ipaUk ?? entry?.content.ipaUk,
    ipaUs: feedback?.ipaUs ?? entry?.content.ipaUs,
    ukAudioUrl: feedback?.ukAudioUrl ?? entry?.ukAudioUrl,
    usAudioUrl: feedback?.usAudioUrl ?? entry?.usAudioUrl,
    meaningVi: feedback?.meaningVi ?? entry?.content.senses[0]?.meaningVi,
    definitionEn: feedback?.definitionEn ?? entry?.content.senses[0]?.definitionEn,
    example: feedback?.example ?? entry?.content.examples[0],
    exampleVi: feedback?.exampleVi ?? entry?.content.examplesVi?.[0],
  }), [entry, feedback]);
  const audioEntry = useMemo(() => questionToAudioEntry(question, reveal), [question, reveal]);
  const audio = useVocabularyAudio(audioEntry, true, slowMode ? 0.75 : undefined);
  const autoPlayedRef = useRef<string | null>(null);
  const autoPlayedFeedbackRef = useRef<string | null>(null);

  useEffect(() => {
    setShowHintMeaning(false);
    setSlowMode(false);
    setMissingSelection(undefined);
    setPasteFullWord(false);
  }, [question.id]);

  // Auto-play once on entering LISTEN_WRITE or CHOOSE_MEANING when not yet checked.
  useEffect(() => {
    if (
      autoPlayAudio &&
      (question.mode === 'LISTEN_WRITE' || question.mode === 'CHOOSE_MEANING') &&
      !feedback &&
      audio.canPlay &&
      autoPlayedRef.current !== question.id
    ) {
      autoPlayedRef.current = question.id;
      void audio.playPronunciation();
    }
  }, [audio.canPlay, audio.playPronunciation, autoPlayAudio, feedback, question.id, question.mode]);

  // Auto-play pronunciation upon checking recall-only modes.
  useEffect(() => {
    if (
      autoPlayAudio &&
      feedback &&
      question.mode !== 'LISTEN_WRITE' &&
      question.mode !== 'CHOOSE_MEANING' &&
      audio.canPlay &&
      autoPlayedFeedbackRef.current !== feedback.questionId
    ) {
      autoPlayedFeedbackRef.current = feedback.questionId;
      void audio.playPronunciation();
    }
  }, [audio.canPlay, audio.playPronunciation, autoPlayAudio, feedback, question.mode]);

  useEffect(() => {
    return () => audio.stop();
  }, [audio.stop, question.id]);

  const lastFeedback = useRef(feedback);
  useEffect(() => {
    if (feedback && lastFeedback.current?.questionId !== feedback.questionId && !feedback.gaveUp) {
      void Haptics.notificationAsync(feedback.correct
        ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error).catch(() => undefined);
    }
    lastFeedback.current = feedback;
  }, [feedback]);

  const checked = Boolean(feedback || question.checked);
  const effectiveDisabled = disabled || checked;
  const imagePath = question.imageId
    ? `/api/v1/vocabulary/entries/${question.entryId}/media/${question.imageId}`
    : null;

  const preferredSlots = ukFirst ? (['ukAudio', 'usAudio'] as const) : (['usAudio', 'ukAudio'] as const);
  const ipaText = ukFirst ? question.ipaUk || question.ipaUs : question.ipaUs || question.ipaUk;
  const meaning = feedback ? resolvePracticeMeaning(question, { ...feedback, meaningVi: reveal.meaningVi }) : undefined;
  const definition = reveal.definitionEn ?? (question.mode === 'CHOOSE_MEANING' ? question.secondaryPrompt : null);
  const baseDiffers = question.mode === 'CONTEXT_CLOZE' && feedback?.baseTerm
    && feedback.baseTerm.normalize('NFKC').toLowerCase() !== feedback.correctAnswer.normalize('NFKC').toLowerCase();
  const correctText = feedback ? resolveOptionDisplay(question, feedback.correctAnswer) : '';
  const answerText = feedback?.learnerAnswer ? resolveOptionDisplay(question, feedback.learnerAnswer) : '';
  const answerShownInline = Boolean(question.options?.length)
    || (question.mode === 'CONTEXT_CLOZE' && (question.clozeSentence ?? question.prompt).includes('_____'));
  const meaningShownInline = question.mode === 'CHOOSE_MEANING'
    && question.options?.some((option) => option.key === feedback?.correctAnswer && option.text === meaning);

  // LETTER_SCRAMBLE state synced with draft answer (guarded to avoid render loops)
  const scrambledLetters = useMemo(() => question.scrambledLetters ?? [], [question.scrambledLetters]);
  const [pickedIndices, setPickedIndices] = useState<number[]>(() =>
    hydrateScrambledIndices(answer, scrambledLetters),
  );
  const lastJoinedRef = useRef<string | null>(null);
  useEffect(() => {
    if (question.mode !== 'LETTER_SCRAMBLE') return;
    if (lastJoinedRef.current === answer) return;
    lastJoinedRef.current = answer;
    setPickedIndices(hydrateScrambledIndices(answer, scrambledLetters));
  }, [answer, question.id, question.mode, scrambledLetters]);

  const updateScramble = (nextIndices: number[]) => {
    const joined = joinScrambledLetters(nextIndices, scrambledLetters, question.wordLengths);
    lastJoinedRef.current = joined;
    setPickedIndices(nextIndices);
    onChangeAnswer(joined);
  };

  // MISSING_LETTERS helpers
  const maskedTerm = question.maskedTerm ?? '';
  const blankPositions = question.blankPositions ?? [];
  const slotChars = useMemo(
    () => extractMissingLettersSlots(answer, maskedTerm, blankPositions),
    [answer, blankPositions, maskedTerm],
  );
  const missingTextValue = slotChars.map((slot) => slot || '_').join('').replace(/_+$/, '')
    .padEnd(missingSelection?.end ?? 0, '_');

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
      setPasteFullWord(false);
      return;
    }
    if (pasteFullWord && cleaned.length > blankPositions.length) return;
    const nextSlots = blankPositions.map((_, idx) => cleaned[idx] === '_' ? '' : cleaned[idx] ?? '');
    onChangeAnswer(buildMissingLettersAnswer(maskedTerm, blankPositions, nextSlots));
  };

  const renderAudioPills = (omitSingle = false) => {
    const played = new Set<string>();
    const slots = preferredSlots.filter((slot) => {
      const endpoint = protectedEntryMedia(audioEntry, slot);
      if (!endpoint || played.has(endpoint)) return false;
      played.add(endpoint);
      return true;
    });
    if (omitSingle && slots.length <= 1) return null;
    return <View className="flex-row flex-wrap items-center justify-center gap-2">
      {slots.map((slot) => {
        const playing = audio.currentSlot === slot && audio.isPlaying;
        const loading = audio.currentSlot === slot && audio.isLoading;
        const isUk = slot === 'ukAudio' && slots.length > 1;
        return (
          <Button
            key={slot}
            size="sm"
            shape="pill"
            variant="outline"
            loading={loading}
            className={isUk ? 'min-h-10 border-destructive/20 bg-destructive-subtle/50 px-3.5' : 'min-h-10 border-primary/25 bg-primary-subtle px-3.5'}
            leftIcon={<Icon icon={playing ? Pause : Volume2} size="inline" tone={isUk ? 'destructive' : 'primary'} />}
            onPress={() => void audio.toggle(slot)}
          >
            <Text numberOfLines={1} className={isUk ? 'text-xs font-semibold text-destructive' : 'text-xs font-semibold text-primary-subtle-foreground'}>
              {slots.length === 1 ? t('vocabularyPractice.playAudio') : slot === 'ukAudio' ? 'UK' : 'US'}
            </Text>
          </Button>
        );
      })}
    </View>;
  };

  const optionWordForKey = (value: string | null | undefined) => {
    if (!value) return '';
    return question.options?.find((opt) => opt.key === value)?.text ?? value;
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
    const resolvedCorrect = feedback ? optionWordForKey(feedback.correctAnswer) : '';
    const resolvedLearner = feedback?.learnerAnswer ? optionWordForKey(feedback.learnerAnswer) : '';
    const displayValue = resolvedCorrect || optionWordForKey(answer.trim()) || '_____';
    return (
      <Text variant="h3" className="leading-8">
        {parts[0]}
        {feedback && !feedback.correct && resolvedLearner ? <>
          <Text className="text-destructive line-through">{resolvedLearner}</Text>{' → '}
        </> : null}
        <Text
          className={cn(
            'rounded-md px-2 py-0.5 font-bold',
            feedback
              ? 'bg-success-subtle text-success-subtle-foreground'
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
        <View className="flex-row flex-wrap items-center justify-center gap-3 rounded-lg border border-border bg-surface p-4">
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
                      'h-11 min-w-[36px] items-center justify-center rounded-md border px-2',
                      letter !== null
                        ? 'border-primary bg-primary-subtle'
                        : 'border-dashed border-input bg-background',
                    )}
                  >
                    <Text variant="h3" className={cn('font-bold text-primary-subtle-foreground',
                      feedback && letter ? practiceCharacterTone(letter, feedback.correctAnswer.replace(/\s+/g, '')[globalSlot] ?? '') : undefined)}>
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
                  'h-12 min-w-[44px] items-center justify-center rounded-md border px-3',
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
    const nextBlankPos = blankPositions[missingSelection?.start ?? missingTextValue.length];

    return (
      <View className="gap-3">
        <View className="flex-row flex-wrap items-center justify-center gap-1.5 rounded-lg border border-border bg-surface p-4">
          {chars.map((ch, idx) => {
            if (ch === ' ') {
              return <View key={idx} className="w-3" />;
            }
            const blankIdx = blankPositions.indexOf(idx);
            const isBlank = blankIdx !== -1;
            const filledChar = isBlank ? slotChars[blankIdx] : ch;
            const isActiveSlot = !effectiveDisabled && idx === nextBlankPos;

            return (
              <Pressable
                key={idx}
                disabled={!isBlank || effectiveDisabled}
                accessibilityRole={isBlank ? 'button' : undefined}
                accessibilityLabel={isBlank ? t('vocabularyPractice.missingSlot', { number: blankIdx + 1 }) : undefined}
                onPress={() => {
                  setMissingSelection({ start: blankIdx, end: blankIdx + 1 });
                  requestAnimationFrame(() => missingInputRef.current?.focus());
                }}
                className={cn(
                  'h-12 min-w-[34px] items-center justify-center rounded-md border px-2',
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
                    feedback && isBlank && filledChar ? practiceCharacterTone(filledChar, feedback.correctAnswer[idx] ?? '') : undefined,
                  )}
                >
                  {filledChar || ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Input
          ref={missingInputRef}
          label={t(pasteFullWord ? 'vocabularyPractice.pasteWholeWord' : 'vocabularyPractice.missingOnly', { count: blankPositions.length })}
          selection={missingSelection}
          onSelectionChange={(event) => setMissingSelection(event.nativeEvent.selection)}
          value={missingTextValue}
          onChangeText={handleMissingTextChange}
          editable={!effectiveDisabled}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          autoComplete="off"
          textContentType="none"
          maxLength={pasteFullWord ? maskedTerm.length : blankPositions.length}
          returnKeyType="done"
          onSubmitEditing={onSubmitEditing}
        />
        {!effectiveDisabled && maskedTerm.length > blankPositions.length ? <Button
          size="sm" variant="ghost" className="self-start" accessibilityState={{ selected: pasteFullWord }}
          onPress={() => { setMissingSelection({ start: 0, end: missingTextValue.length }); setPasteFullWord(!pasteFullWord); missingInputRef.current?.focus(); }}>
          {t(pasteFullWord ? 'vocabularyPractice.missingOnly' : 'vocabularyPractice.pasteWholeWord', { count: blankPositions.length })}
        </Button> : null}
      </View>
    );
  };

  return (
    <View className="gap-4">
      {showMode && <View className={cn('flex-row items-center gap-1.5 self-start rounded-pill px-3 py-1.5', mode.bgClass)}>
        <Icon icon={mode.icon} tone={mode.tone} size="inline" />
        <Text variant="caption">{t(`vocabularyStudy.modes.${question.mode}`)}</Text>
      </View>}
      {question.mode === 'LISTEN_WRITE' ? (!feedback ? (
        <View className="items-center gap-3 rounded-xl border border-border bg-surface p-5">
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
            <Button
              size="sm"
              shape="pill"
              variant={slowMode ? 'soft' : 'outline'}
              leftIcon={<Icon icon={Snail} size="inline" tone={slowMode ? 'primary' : 'muted'} />}
              disabled={slowPending}
              onPress={async () => {
                const next = !slowMode;
                setSlowPending(true);
                try {
                  await Promise.resolve(audio.setRate(next ? 0.75 : preferences.defaultPlaybackSpeed));
                  setSlowMode(next);
                  await audio.playPronunciation();
                } catch {
                  // The player exposes playback failures through its own state.
                } finally {
                  setSlowPending(false);
                }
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
      ) : null) : question.mode === 'CHOOSE_MEANING' ? (
        <View className="items-center gap-2.5 rounded-xl border border-border bg-surface p-4">
          {question.pos ? <PartOfSpeechBadge pos={question.pos} /> : null}
          <Text variant="display" selectable accessibilityRole="header" className="text-center">
            {question.prompt}
          </Text>
          {ipaText ? (
            <Text variant="body" className="text-center text-sm font-medium text-primary" selectable>
              {ipaText}
            </Text>
          ) : null}
          {imagePath ? (
            <AuthImage
              uri={coreMediaUrl(imagePath)}
              cacheKey={`practice-img:${question.entryId}:${question.imageId}`}
              fallbackVariant="cover"
              compactFallback
              contentFit="contain"
              className="rounded-xl"
              style={{ width: 64, height: 64 }}
            />
          ) : null}
          {!feedback && audio.canPlay ? (
            <Button
              size="sm"
              shape="pill"
              variant="outline"
              loading={audio.isLoading}
              className="min-h-10 border-primary/25 bg-primary-subtle px-3.5"
              leftIcon={<Icon icon={audio.isPlaying ? Pause : Volume2} size="inline" tone="primary" />}
              onPress={() => void audio.playPronunciation()}
            >
              {t('vocabularyPractice.playAudio')}
            </Button>
          ) : null}
        </View>
      ) : (
        <View className="gap-3 rounded-xl border border-border bg-surface p-4">
          <View className="flex-row items-start gap-3">
            <View className="min-w-0 flex-1 gap-1.5">
              {question.pos ? <PartOfSpeechBadge pos={question.pos} /> : null}
              {question.mode === 'CONTEXT_CLOZE' ? (
                renderClozeSentence()
              ) : (
                <Text
                  variant="h2"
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

          {!feedback && question.mode === 'CONTEXT_CLOZE' && question.secondaryPrompt ? (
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
        </View>
      )}

      {/* Interactive Input Surface per Mode */}
      {(question.mode === 'CHOOSE_MEANING' || question.mode === 'CHOOSE_WORD' || question.mode === 'CONTEXT_CLOZE') && question.options?.length ? (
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
                  if (onSelectOption) {
                    onSelectOption(opt.key);
                  } else {
                    onChangeAnswer(opt.key);
                  }
                }}
              />
            );
          })}
        </View>
      ) : null}

      {question.mode === 'LETTER_SCRAMBLE' ? renderScrambleGroups() : null}

      {question.mode === 'MISSING_LETTERS' ? renderMissingLetters() : null}

      {!feedback && (question.mode === 'LISTEN_WRITE' || (question.mode === 'CONTEXT_CLOZE' && !question.options?.length)) ? (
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
        <View className="gap-2.5 border-t border-border pt-3" testID="practice-question-feedback">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <View className="min-w-0 flex-1 gap-0.5">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={feedback.correct ? CheckCircle2 : CircleAlert} size="inline"
                  tone={feedback.correct ? 'success' : feedback.gaveUp ? 'warning' : 'destructive'} />
                <Text variant="caption" className="flex-1">
                  {t(feedback.correct ? 'vocabularyPractice.correctBadge'
                    : feedback.gaveUp ? 'vocabularyPractice.gaveUpBadge' : 'vocabularyPractice.wrongBadge')}
                </Text>
              </View>
              {!answerShownInline && <Text variant="h3" selectable>{correctText}</Text>}
              {baseDiffers && <Text variant="caption">{t('vocabularyPractice.baseTerm', { term: feedback.baseTerm })}</Text>}
              {answerText && !feedback.correct && question.mode === 'LISTEN_WRITE' && (
                <Text variant="caption" className="text-muted-foreground">
                  {t('vocabularyPractice.yourAnswerWas', { answer: '' })}
                  {[...answerText].map((character, index) => (
                    <Text key={index} className={practiceCharacterTone(character, feedback.correctAnswer[index] ?? '')}>{character}</Text>
                  ))}
                </Text>
              )}
            </View>
            {question.mode === 'LISTEN_WRITE' && imagePath && <AuthImage uri={coreMediaUrl(imagePath)}
              fallbackVariant="cover" contentFit="contain" className="h-14 w-14 rounded-md" />}
            <SaveWordButton
              item={{
                sourceEntryId: question.entryId,
                senseIndex: 0,
                sourceContextType: 'VOCABULARY',
                ...(question.unitId ? { sourceContextId: question.unitId } : {}),
                term: feedback.baseTerm || question.prompt,
                ...(question.pos ? { partOfSpeech: question.pos } : {}),
                ...(meaning ? { meaningVi: meaning } : {}),
                ...(definition ? { definitionEn: definition } : {}),
                ...(reveal.example ? { contextSentence: reveal.example } : {}),
                ...(reveal.exampleVi ? { contextTranslationVi: reveal.exampleVi } : {}),
              }}
              size="sm"
            />
          </View>
          <View className="flex-row flex-wrap gap-2">{preferredSlots.map((slot) => {
            const ipa = slot === 'ukAudio' ? audioEntry.content.ipaUk : audioEntry.content.ipaUs;
            return ipa ? <Text key={slot} variant="caption" selectable>{slot === 'ukAudio' ? 'UK' : 'US'} {ipa}</Text> : null;
          })}</View>
          {renderAudioPills()}
          {meaning && !meaningShownInline && <Text selectable>{meaning}</Text>}
          {definition && definition !== meaning && <Text selectable variant="caption">{definition}</Text>}
          {reveal.example && <Text selectable>{reveal.example}</Text>}
          {reveal.exampleVi && <Text selectable variant="caption">{reveal.exampleVi}</Text>}
        </View>
      ) : null}
    </View>
  );
}
