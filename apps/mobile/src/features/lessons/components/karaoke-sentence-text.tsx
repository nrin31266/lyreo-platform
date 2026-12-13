import { Fragment, memo, useMemo } from 'react';
import { Text as RNText } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { PlaybackController } from '@/media/types';
import { buildAnnotatedWordRuns } from '../lesson-logic';
import type { LessonSentence } from '../types';
import { useKaraokeCursor } from '../use-karaoke-cursor';

/**
 * Isolated word-level Karaoke sentence renderer. Subscribes directly to playback position
 * so high-frequency word ticks never trigger parent screen re-renders.
 */
export const KaraokeSentenceText = memo(function KaraokeSentenceText({
  sentence,
  controller,
  enabled,
  thoughtGroups,
  highlightVocabulary = false,
  highlightGrammar = false,
  onLookupWord,
  textClassName = 'text-[17px] font-medium leading-[27px] text-foreground',
}: {
  sentence: LessonSentence;
  controller: PlaybackController | null;
  enabled: boolean;
  thoughtGroups?: boolean;
  highlightVocabulary?: boolean;
  highlightGrammar?: boolean;
  onLookupWord?: (term: string) => void;
  textClassName?: string;
}) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  const targets = useMemo(() => [sentence], [sentence]);
  const cursor = useKaraokeCursor(targets, controller, Boolean(enabled && controller?.isPlaying));
  const activeWordPos = cursor.activeSentenceId === sentence.id ? cursor.activeWordPosition : null;
  const thoughtBoundaries = useMemo(
    () => (thoughtGroups ? new Set(sentence.thoughtGroups.map((group) => group.tokenEnd)) : null),
    [sentence.thoughtGroups, thoughtGroups],
  );
  const wordRuns = useMemo(
    () =>
      buildAnnotatedWordRuns(
        sentence.words,
        highlightVocabulary ? sentence.vocabulary : [],
        highlightGrammar ? sentence.grammar : [],
      ),
    [highlightGrammar, highlightVocabulary, sentence.grammar, sentence.vocabulary, sentence.words],
  );

  if (sentence.words.length === 0) {
    return <Text className={textClassName}>{sentence.expectedText ?? sentence.text}</Text>;
  }

  return (
    <Text className={textClassName}>
      {wordRuns.map((run, runIdx) => {
        const lastWord = run.words[run.words.length - 1];
        const trailingSlash = Boolean(lastWord && thoughtBoundaries?.has(lastWord.tokenEnd));
        const runUnderlineColor = run.kind === 'grammar' ? colors.accent : colors.primary;

        const renderWords = run.words.map((word, wordIdx) => {
          const isWordActive = enabled && activeWordPos === word.position;
          const innerSlash = wordIdx < run.words.length - 1 && Boolean(thoughtBoundaries?.has(word.tokenEnd));
          return (
            <Fragment key={`${sentence.id}-${word.position}`}>
              {wordIdx > 0 ? ' ' : null}
              <RNText
                accessibilityRole={onLookupWord ? 'button' : undefined}
                accessibilityLabel={onLookupWord ? t('lessons.lookup.word', { word: word.surfaceText }) : undefined}
                onPress={onLookupWord ? () => onLookupWord(word.surfaceText) : undefined}
                style={
                  isWordActive
                    ? {
                        color: colors.primary,
                        backgroundColor: colors.primarySubtle,
                        textDecorationLine: 'underline',
                        textDecorationColor: colors.primary,
                        borderRadius: 4,
                      }
                    : { color: colors.foreground }
                }
              >
                {word.surfaceText}
              </RNText>
              {innerSlash ? (
                <RNText style={{ color: colors.mutedForeground }}>{' /'}</RNText>
              ) : null}
            </Fragment>
          );
        });

        return (
          <Fragment key={`run-${sentence.id}-${runIdx}`}>
            {runIdx > 0 ? ' ' : null}
            {run.kind !== null ? (
              <RNText
                style={{
                  textDecorationLine: 'underline',
                  textDecorationColor: runUnderlineColor,
                }}
              >
                {renderWords}
              </RNText>
            ) : (
              renderWords
            )}
            {trailingSlash ? (
              <RNText style={{ color: colors.mutedForeground }}>{' /'}</RNText>
            ) : null}
          </Fragment>
        );
      })}
    </Text>
  );
});
