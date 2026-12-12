import { Fragment, memo, useMemo } from 'react';
import { Text as RNText, View } from 'react-native';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { PlaybackController } from '@/media/types';
import type { LessonSentence } from '../types';
import { useKaraokeCursor } from '../use-karaoke-cursor';

/**
 * Autonomous YouTube subtitle overlay that subscribes directly to playback positions
 * so frame-by-frame word highlighting never re-renders the parent screen or WebView.
 */
export const YouTubeKaraokeOverlay = memo(function YouTubeKaraokeOverlay({
  sentences,
  controller,
  enabled,
  karaokeWords,
  showTranslation,
}: {
  sentences: readonly LessonSentence[];
  controller: PlaybackController | null;
  enabled: boolean;
  karaokeWords: boolean;
  showTranslation: boolean;
}) {
  const colors = useSafeThemeColors();
  const cursor = useKaraokeCursor(sentences, controller, enabled);
  const activeSentence = useMemo(
    () => (cursor.activeSentenceId ? sentences.find((item) => item.id === cursor.activeSentenceId) ?? null : null),
    [cursor.activeSentenceId, sentences],
  );

  if (!enabled || !activeSentence) return null;

  return (
    <View pointerEvents="none" className="absolute inset-x-3 bottom-7 z-10 items-center">
      <View className="max-w-full rounded-xl bg-black/80 px-3 py-1.5">
        {karaokeWords && activeSentence.words.length > 0 ? (
          <RNText numberOfLines={2} className="text-center text-xs font-semibold leading-5 text-white">
            {activeSentence.words.map((word, idx) => {
              const isActive = cursor.activeWordPosition === word.position;
              return (
                <Fragment key={`${activeSentence.id}-${word.position}`}>
                  {idx > 0 ? ' ' : null}
                  <RNText
                    style={
                      isActive
                        ? {
                            backgroundColor: colors.primary,
                            color: colors.primaryForeground,
                            borderRadius: 4,
                          }
                        : undefined
                    }
                  >
                    {word.surfaceText}
                  </RNText>
                </Fragment>
              );
            })}
          </RNText>
        ) : (
          <Text numberOfLines={2} className="text-center text-xs font-semibold leading-5 text-white">
            {activeSentence.text}
          </Text>
        )}

        {showTranslation && activeSentence.translation ? (
          <Text numberOfLines={1} className="mt-0.5 text-center text-[11px] leading-4 text-white/80">
            {activeSentence.translation}
          </Text>
        ) : null}
      </View>
    </View>
  );
});
