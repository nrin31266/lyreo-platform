import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Minus,
  Pause,
  Play,
  Plus,
  Volume2,
} from 'lucide-react-native';
import { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import {
  SHADOWING_PASS_SCORE,
  type MarkedReferencePart,
  buildMarkedReferenceParts,
  shadowingScoreTone,
  sortPhonemesByWeakest,
  summarizeShadowingFeedback,
  wordPlaybackRangeMs,
} from './shadowing-logic';
import type { ShadowingAssessmentResult, ShadowingWord, ShadowingWordError } from './shadowing-types';
import type { ShadowingAttemptPlayerController } from './use-shadowing-attempt-player';

const ISSUE_TYPES: readonly Exclude<ShadowingWordError, 'NONE'>[] = [
  'MISPRONUNCIATION',
  'OMISSION',
  'INSERTION',
];

type TokenChip = {
  key: string;
  label: string;
  wordIndex?: number;
};

function groupMarkedTokens(parts: readonly MarkedReferencePart[]): TokenChip[] {
  const tokens: TokenChip[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i]!;
    if (part.wordIndex != null) {
      tokens.push({ key: `w-${part.wordIndex}-${i}`, label: part.text, wordIndex: part.wordIndex });
      continue;
    }
    const trimmed = part.text.trim();
    if (!trimmed) continue;
    if (tokens.length > 0 && /^[,.;:!?…'’”)]+$/.test(trimmed)) {
      tokens[tokens.length - 1]!.label += trimmed;
    } else {
      tokens.push({ key: `p-${i}`, label: trimmed });
    }
  }
  return tokens;
}

function toneColorFromColors(
  colors: ReturnType<typeof useSafeThemeColors>,
  tone: 'success' | 'warning' | 'destructive',
): { fg: string; bg: string; border: string } {
  switch (tone) {
    case 'success':
      return { fg: colors.success, bg: colors.successSubtle, border: colors.success };
    case 'warning':
      return { fg: colors.warning, bg: colors.warningSubtle, border: colors.warning };
    case 'destructive':
    default:
      return { fg: colors.destructive, bg: colors.destructiveSubtle, border: colors.destructive };
  }
}

function IssueIcon({ error }: { error: Exclude<ShadowingWordError, 'NONE'> }) {
  if (error === 'MISPRONUNCIATION') return <Icon icon={AlertCircle} size={12} tone="destructive" />;
  if (error === 'OMISSION') return <Icon icon={Minus} size={12} tone="warning" />;
  return <Icon icon={Plus} size={12} tone="primary" />;
}

export const ShadowingFeedbackCard = memo(function ShadowingFeedbackCard({
  referenceText,
  result,
  audioAvailable,
  attemptPlayer,
  isReferencePlaying,
  onToggleReference,
  onLookupWord,
  onNextSentence,
}: {
  referenceText: string;
  result: ShadowingAssessmentResult;
  audioAvailable: boolean;
  attemptPlayer: ShadowingAttemptPlayerController;
  isReferencePlaying: boolean;
  onToggleReference: () => void;
  onLookupWord: (term: string) => void;
  onNextSentence?: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const { words, scores, durationMs, transcript } = result;

  const summary = useMemo(() => summarizeShadowingFeedback(result), [result]);
  const firstIssueIndex =
    summary.issueIndices.find((idx) => words[idx]?.error === 'MISPRONUNCIATION')
    ?? summary.issueIndices.find((idx) => words[idx]?.error === 'OMISSION')
    ?? summary.issueIndices[0]
    ?? -1;

  const [selectedWordIndex, setSelectedWordIndex] = useState<number>(() =>
    firstIssueIndex >= 0 ? firstIssueIndex : 0,
  );
  const [selectedPhonemeIndex, setSelectedPhonemeIndex] = useState<number>(0);

  useEffect(() => {
    setSelectedWordIndex(firstIssueIndex >= 0 ? firstIssueIndex : 0);
    setSelectedPhonemeIndex(0);
  }, [firstIssueIndex, result]);

  const markedParts = useMemo(
    () => buildMarkedReferenceParts(referenceText, words),
    [referenceText, words],
  );
  const tokenChips = useMemo(
    () => (markedParts ? groupMarkedTokens(markedParts) : null),
    [markedParts],
  );

  const selectedWord: ShadowingWord | undefined = words[selectedWordIndex];
  const sortedPhonemes = useMemo(
    () => (selectedWord ? sortPhonemesByWeakest(selectedWord.phonemes) : []),
    [selectedWord],
  );

  const overallValue = scores.overall == null ? 0 : Math.round(scores.overall);
  const overallTone = shadowingScoreTone(scores.overall);
  const overallPalette = toneColorFromColors(colors, overallTone);
  const passed = scores.overall != null && Math.round(scores.overall) >= SHADOWING_PASS_SCORE;

  const canPlayAudio = audioAvailable && !attemptPlayer.audioUnavailable;
  const wordRange = selectedWord ? wordPlaybackRangeMs(selectedWord, durationMs) : null;
  const canPlaySelectedWord = Boolean(
    canPlayAudio
    && selectedWord
    && selectedWord.error !== 'OMISSION'
    && wordRange,
  );

  const issueCount = summary.issueIndices.length;
  const currentIssuePos = summary.issueIndices.indexOf(selectedWordIndex);

  const coachingText = (() => {
    switch (summary.focusKind) {
      case 'passed':
        return t('lessons.shadowing.coaching.passed');
      case 'omission':
        return t('lessons.shadowing.coaching.omission', { count: summary.omittedCount });
      case 'mispronunciation':
        return summary.weakestPhoneme
          ? t('lessons.shadowing.coaching.mispronunciationWithIpa', {
              count: summary.mispronouncedCount,
              ipa: summary.weakestPhoneme,
            })
          : t('lessons.shadowing.coaching.mispronunciation', { count: summary.mispronouncedCount });
      case 'fluency':
        return t('lessons.shadowing.coaching.fluency');
      case 'general':
      default:
        return t('lessons.shadowing.coaching.general');
    }
  })();

  const handleSelectWord = (wordIndex: number) => {
    setSelectedWordIndex(wordIndex);
    setSelectedPhonemeIndex(0);
    const word = words[wordIndex];
    if (word && canPlayAudio && word.error !== 'OMISSION' && wordPlaybackRangeMs(word, durationMs)) {
      void attemptPlayer.playSpan(word, durationMs);
    }
  };

  const handleStepIssue = (delta: -1 | 1) => {
    if (summary.issueIndices.length === 0) return;
    const basePos = currentIssuePos >= 0 ? currentIssuePos : 0;
    const nextPos = (basePos + delta + summary.issueIndices.length) % summary.issueIndices.length;
    handleSelectWord(summary.issueIndices[nextPos]!);
  };

  const renderWordChip = (wordIndex: number, label: string, key: string) => {
    const word = words[wordIndex];
    if (!word) return null;
    const isSelected = wordIndex === selectedWordIndex;
    const isActive = attemptPlayer.activeWordIndex === wordIndex;

    let backgroundColor = 'transparent';
    let textColor = colors.foreground;
    let borderColor = isSelected ? colors.focusRing : 'transparent';
    let borderStyle: 'solid' | 'dashed' | 'dotted' = 'solid';
    let borderBottomColor = isSelected ? colors.focusRing : 'transparent';
    let borderBottomWidth = isSelected ? 1.5 : 0;

    if (word.error === 'MISPRONUNCIATION') {
      backgroundColor = colors.destructiveSubtle;
      textColor = colors.destructiveSubtleForeground;
      borderBottomColor = colors.destructive;
      borderBottomWidth = 2;
      borderColor = isSelected ? colors.focusRing : 'transparent';
    } else if (word.error === 'OMISSION') {
      backgroundColor = 'transparent';
      textColor = colors.warning;
      borderColor = isSelected ? colors.focusRing : colors.warning;
      borderStyle = isSelected ? 'solid' : 'dashed';
      borderBottomColor = borderColor;
      borderBottomWidth = isSelected ? 1.5 : 1;
    } else if (word.error === 'INSERTION') {
      backgroundColor = colors.primarySubtle;
      textColor = colors.primarySubtleForeground;
      borderColor = isSelected ? colors.focusRing : colors.primary;
      borderStyle = isSelected ? 'solid' : 'dotted';
      borderBottomColor = borderColor;
      borderBottomWidth = isSelected ? 1.5 : 1;
    } else if (isSelected) {
      backgroundColor = colors.muted;
    }

    if (isActive) {
      backgroundColor = colors.primarySubtle;
      textColor = colors.primary;
      borderColor = colors.primary;
      borderStyle = 'solid';
      borderBottomColor = colors.primary;
      borderBottomWidth = 1.5;
    }

    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={`${label} · ${t(`lessons.shadowing.word.${word.error}`)}`}
        onPress={() => handleSelectWord(wordIndex)}
        hitSlop={2}
        className="rounded-lg px-2 py-1 active:opacity-80"
        style={{
          backgroundColor,
          borderColor,
          borderWidth: borderColor === 'transparent' ? 0 : 1.25,
          borderBottomColor,
          borderBottomWidth: borderColor === 'transparent' ? borderBottomWidth : 1.5,
          borderStyle,
        }}
      >
        <Text
          className="text-[15px] leading-[20px]"
          style={{
            color: textColor,
            fontWeight: word.error !== 'NONE' || isSelected ? '700' : '500',
          }}
        >
          {word.error === 'INSERTION' ? `+${label}` : label}
        </Text>
      </Pressable>
    );
  };

  return (
    <Card className="gap-3.5 border-border/70 bg-surface" padding="md">
      {/* 1. Compact Score, Status & Coaching Takeaway */}
      <View className="gap-2">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-row items-center gap-2.5">
            <Text
              numeric
              accessibilityLabel={t('lessons.shadowing.scores.overall')}
              className="text-[30px] font-bold leading-9"
              style={{ color: overallPalette.fg }}
            >
              {`${overallValue}%`}
            </Text>
            <Badge
              tone={passed ? 'success' : 'warning'}
              label={t(passed ? 'lessons.shadowing.passedBadge' : 'lessons.shadowing.needsPracticeBadge')}
              icon={
                passed ? (
                  <Icon icon={CheckCircle2} size={12} tone="success" />
                ) : (
                  <Icon icon={AlertCircle} size={12} tone="warning" />
                )
              }
            />
          </View>

          {issueCount === 0 && words.length > 0 ? (
            <Badge tone="success" label={t('lessons.shadowing.noIssues')} />
          ) : issueCount > 0 ? (
            <Badge tone="outline" label={t('lessons.shadowing.issueCount', { count: issueCount })} />
          ) : null}
        </View>

        <Text variant="caption" className="leading-[19px] text-foreground">
          {coachingText}
        </Text>

        {/* Subscore Bar Row */}
        <View className="flex-row items-start gap-3 pt-1">
          {(['accuracy', 'fluency', 'completeness'] as const).map((metric) => {
            const raw = scores[metric];
            const val = raw == null ? null : Math.max(0, Math.min(100, Math.round(raw)));
            const tone = shadowingScoreTone(val);
            const palette = toneColorFromColors(colors, tone);
            return (
              <View key={metric} className="min-w-0 flex-1 gap-1">
                <View className="flex-row items-baseline justify-between gap-1">
                  <Text variant="micro" numberOfLines={1} className="shrink text-muted-foreground">
                    {t(`lessons.shadowing.scores.${metric}`)}
                  </Text>
                  <Text
                    variant="caption"
                    numeric
                    className="font-bold"
                    style={{ color: val == null ? colors.mutedForeground : palette.fg }}
                  >
                    {val == null ? '—' : val}
                  </Text>
                </View>
                <View className="h-1 overflow-hidden rounded-full bg-muted">
                  <View
                    style={{
                      width: `${val ?? 0}%`,
                      height: '100%',
                      borderRadius: 999,
                      backgroundColor: val == null ? colors.mutedForeground : palette.fg,
                    }}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </View>

      {/* 2. Scannable Word-by-word Interactive Breakdown */}
      <View className="gap-2 border-t border-border/50 pt-3">
        <View className="flex-row flex-wrap items-center justify-between gap-1.5">
          <Text variant="caption" numberOfLines={1} className="px-0.5 font-semibold text-foreground">
            {t('lessons.shadowing.wordReview')}
          </Text>
          <View className="flex-row flex-wrap items-center gap-1.5">
            {ISSUE_TYPES.map((errType) => {
              const count = words.filter((w) => w.error === errType).length;
              if (count === 0) return null;
              return (
                <Badge
                  key={errType}
                  tone={errType === 'MISPRONUNCIATION' ? 'destructive' : errType === 'OMISSION' ? 'warning' : 'primary'}
                  label={`${t(`lessons.shadowing.word.${errType}`)} · ${count}`}
                  icon={<IssueIcon error={errType} />}
                />
              );
            })}
          </View>
        </View>

        {words.length > 0 ? (
          <Text variant="micro" className="text-muted-foreground">
            {t('lessons.shadowing.tapWordHint')}
          </Text>
        ) : null}

        {tokenChips ? (
          <View className="flex-row flex-wrap items-center gap-x-1 gap-y-1.5 pt-0.5">
            {tokenChips.map((chip) =>
              chip.wordIndex != null ? (
                renderWordChip(chip.wordIndex, chip.label, chip.key)
              ) : (
                <Text key={chip.key} className="px-0.5 text-[15px] text-muted-foreground">
                  {chip.label}
                </Text>
              ),
            )}
          </View>
        ) : (
          <View className="gap-2 pt-0.5">
            <Text className="text-[15px] leading-[23px] text-foreground">{referenceText}</Text>
            {words.length > 0 ? (
              <View className="flex-row flex-wrap gap-1.5">
                {words.map((word, index) => renderWordChip(index, word.text, `${word.text}-${index}`))}
              </View>
            ) : null}
          </View>
        )}
      </View>

      {/* 3. Flat Hairline Selected Word & IPA Phoneme Inspector */}
      {selectedWord ? (
        <View className="gap-2 border-t border-border/50 pt-3">
          <View className="flex-row items-center justify-between gap-2">
            <View className="min-w-0 flex-1 flex-row flex-wrap items-center gap-2">
              <Text variant="subtitle" className="font-bold text-foreground">
                {selectedWord.text}
              </Text>
              <Badge
                tone={
                  selectedWord.error === 'NONE'
                    ? 'success'
                    : selectedWord.error === 'MISPRONUNCIATION'
                      ? 'destructive'
                      : selectedWord.error === 'OMISSION'
                        ? 'warning'
                        : 'primary'
                }
                label={t(`lessons.shadowing.word.${selectedWord.error}`)}
              />
              {selectedWord.accuracy != null ? (
                <Text variant="caption" numeric className="font-semibold text-muted-foreground">
                  {t('lessons.shadowing.scoreOutOf100', { score: Math.round(selectedWord.accuracy) })}
                </Text>
              ) : null}
            </View>

            {summary.issueIndices.length > 1 ? (
              <View className="flex-row items-center gap-1">
                <IconButton
                  accessibilityLabel={t('lessons.shadowing.prevIssue')}
                  variant="outline"
                  size="xs"
                  hitSlop={4}
                  icon={<Icon icon={ChevronLeft} size={14} />}
                  onPress={() => handleStepIssue(-1)}
                />
                <IconButton
                  accessibilityLabel={t('lessons.shadowing.nextIssue')}
                  variant="outline"
                  size="xs"
                  hitSlop={4}
                  icon={<Icon icon={ChevronRight} size={14} />}
                  onPress={() => handleStepIssue(1)}
                />
              </View>
            ) : null}
          </View>

          <Text variant="micro" className="text-muted-foreground">
            {t(`lessons.shadowing.wordTip.${selectedWord.error}`)}
          </Text>

          {selectedWord.error === 'OMISSION' || !wordRange ? (
            <Text variant="micro" className="text-muted-foreground">
              {t(selectedWord.error === 'OMISSION' ? 'lessons.shadowing.noWordAudio' : 'lessons.shadowing.noWordTiming')}
            </Text>
          ) : null}

          {sortedPhonemes.length > 0 ? (
            <View className="gap-1.5">
              <Text variant="micro" className="font-semibold text-muted-foreground">
                {t('lessons.shadowing.phonemesTitle')}
              </Text>
              <View className="flex-row flex-wrap gap-1.5">
                {sortedPhonemes.map((phoneme, index) => {
                  const tone = shadowingScoreTone(phoneme.accuracy);
                  const palette = toneColorFromColors(colors, tone);
                  const phonemeSpan = wordPlaybackRangeMs(phoneme, durationMs)
                    ? phoneme
                    : wordRange && selectedWord.error !== 'OMISSION'
                      ? selectedWord
                      : null;
                  const playable = Boolean(canPlayAudio && phonemeSpan);
                  const isChosen = index === selectedPhonemeIndex;
                  const scoreLabel = phoneme.accuracy == null ? '—' : Math.round(phoneme.accuracy);
                  return (
                    <Pressable
                      key={`${phoneme.ipa}-${index}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('lessons.shadowing.playPhoneme', { ipa: phoneme.ipa })}
                      onPress={() => {
                        setSelectedPhonemeIndex(index);
                        if (playable && phonemeSpan) {
                          void attemptPlayer.playSpan(phonemeSpan, durationMs);
                        }
                      }}
                      className="flex-row items-center gap-1 rounded-full border px-2.5 py-1 active:opacity-80"
                      style={{
                        backgroundColor: palette.bg,
                        borderColor: isChosen ? palette.border : colors.border,
                      }}
                    >
                      {playable ? <Icon icon={Play} size={10} color={palette.fg} /> : null}
                      <Text variant="caption" numeric className="font-semibold" style={{ color: palette.fg }}>
                        {`/${phoneme.ipa}/ · ${scoreLabel}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          <View className="flex-row flex-wrap items-center gap-2 pt-0.5">
            {canPlaySelectedWord ? (
              <Button
                size="xs"
                variant="outline"
                leftIcon={<Icon icon={Volume2} size={13} tone="primary" />}
                onPress={() => void attemptPlayer.playSpan(selectedWord, durationMs)}
              >
                <Text numberOfLines={1} className="px-0.5 text-xs font-semibold text-foreground">
                  {t('lessons.shadowing.playWord')}
                </Text>
              </Button>
            ) : null}
            <Button
              size="xs"
              variant="outline"
              leftIcon={<Icon icon={BookOpen} size={13} tone="foreground" />}
              onPress={() => onLookupWord(selectedWord.text)}
            >
              <Text numberOfLines={1} className="px-0.5 text-xs font-semibold text-foreground">
                {t('lessons.shadowing.lookupWord')}
              </Text>
            </Button>
          </View>
        </View>
      ) : null}

      {/* 4. AI Heard, A/B Comparison & Next CTA */}
      <View className="gap-2.5 border-t border-border/50 pt-3">
        {transcript ? (
          <View className="gap-0.5">
            <Text variant="micro" className="font-semibold text-muted-foreground">
              {t('lessons.shadowing.heardLabel')}
            </Text>
            <Text variant="caption" className="text-foreground">
              {transcript}
            </Text>
          </View>
        ) : null}

        <View className="flex-row gap-2">
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            leftIcon={<Icon icon={isReferencePlaying ? Pause : Play} size={15} tone="primary" />}
            onPress={onToggleReference}
          >
            {t(isReferencePlaying ? 'lessons.shadowing.pauseReference' : 'lessons.shadowing.playReference')}
          </Button>
          <Button
            size="sm"
            variant={attemptPlayer.isPlaying ? 'default' : 'soft'}
            className="flex-1"
            disabled={!canPlayAudio || attemptPlayer.isLoading}
            loading={attemptPlayer.isLoading}
            leftIcon={
              <Icon
                icon={attemptPlayer.isPlaying ? Pause : Volume2}
                size={15}
                tone={attemptPlayer.isPlaying ? 'primaryForeground' : 'primary'}
              />
            }
            onPress={() => void attemptPlayer.toggleFullPlayback()}
          >
            {t(attemptPlayer.isPlaying ? 'lessons.shadowing.pauseRecording' : 'lessons.shadowing.playRecording')}
          </Button>
        </View>

        {!audioAvailable || attemptPlayer.audioUnavailable ? (
          <View className="flex-row items-center gap-1.5">
            <Icon icon={Clock} size={13} tone="muted" />
            <Text variant="micro" className="flex-1 text-muted-foreground">
              {t('lessons.shadowing.recordingExpired24h')}
            </Text>
          </View>
        ) : attemptPlayer.error ? (
          <AlertBanner
            tone="error"
            message={t('lessons.shadowing.errors.audioPlayFailed')}
            actionLabel={t('common:actions.retry')}
            onAction={attemptPlayer.retry}
          />
        ) : null}

        {onNextSentence ? (
          <Button variant={passed ? 'default' : 'outline'} onPress={onNextSentence}>
            {t('lessons.shadowing.nextSentence')}
          </Button>
        ) : null}
      </View>
    </Card>
  );
});
