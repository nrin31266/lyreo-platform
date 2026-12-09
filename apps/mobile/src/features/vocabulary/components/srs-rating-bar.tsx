import * as Haptics from 'expo-haptics';
import type { TFunction } from 'i18next';
import { Check, SkipForward } from 'lucide-react-native';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { layout } from '@/theme/primitives';
import { FLASHCARD_RATINGS, type FlashcardRating, type IntervalPreviews } from '../flashcard-types';

const RATING_STYLES: Record<
  FlashcardRating,
  { container: string; label: string; interval: string }
> = {
  AGAIN: {
    container: 'border-destructive/45 bg-surface',
    label: 'text-destructive',
    interval: 'text-destructive/80',
  },
  HARD: {
    container: 'border-warning/50 bg-surface',
    label: 'text-warning',
    interval: 'text-warning/80',
  },
  GOOD: {
    container: 'border-primary/45 bg-surface',
    label: 'text-primary',
    interval: 'text-primary/80',
  },
  EASY: {
    container: 'border-success/45 bg-surface',
    label: 'text-success',
    interval: 'text-success/80',
  },
};

const DEFAULT_FALLBACK_MINUTES: Record<FlashcardRating, number> = {
  AGAIN: 1,
  HARD: 360,
  GOOD: 1440,
  EASY: 4320,
};

function formatIntervalLabel(
  t: TFunction<'mobile'>,
  rating: FlashcardRating,
  previews?: IntervalPreviews | null,
): string {
  const preview = previews?.[rating];
  if (!preview) {
    const mins = DEFAULT_FALLBACK_MINUTES[rating];
    if (mins < 60) return t('vocabularyFlashcards.intervalMinutes', { count: mins });
    if (mins < 1440) return t('vocabularyFlashcards.intervalHours', { count: Math.round(mins / 60) });
    const days = Math.round(mins / 1440);
    return t('vocabularyFlashcards.interval', { days, count: days });
  }
  if (typeof preview.intervalMinutes === 'number' && preview.intervalMinutes < 1440) {
    if (preview.intervalMinutes < 60) {
      return t('vocabularyFlashcards.intervalMinutes', { count: Math.max(1, Math.round(preview.intervalMinutes)) });
    }
    return t('vocabularyFlashcards.intervalHours', { count: Math.max(1, Math.round(preview.intervalMinutes / 60)) });
  }
  const days = Math.max(1, preview.intervalDays);
  return t('vocabularyFlashcards.interval', { days, count: days });
}

export function SrsRatingBar({
  previews,
  disabled,
  flowing = false,
  onRate,
  onSkip,
  onMarkMastered,
}: {
  previews?: IntervalPreviews | null;
  disabled?: boolean;
  flowing?: boolean;
  onRate: (rating: FlashcardRating) => void;
  onSkip?: () => void;
  onMarkMastered?: () => void;
}) {
  const { t } = useTranslation('mobile');
  const { width, fontScale } = useWindowDimensions();
  const stackedGrid = flowing || width < 340 || fontScale >= layout.largeTextScale;
  const singleColumn = flowing && fontScale >= 1.5;

  return (
    <View className="gap-2">
      <View className={stackedGrid ? 'flex-row flex-wrap gap-2' : 'flex-row items-stretch gap-1.5'}>
        {FLASHCARD_RATINGS.map((rating) => {
          const ratingLabel = t(`vocabularyFlashcards.ratings.${rating}`);
          const intervalLabel = formatIntervalLabel(t, rating, previews);
          const tone = RATING_STYLES[rating];

          return (
            <Pressable
              key={rating}
              accessibilityRole="button"
              accessibilityLabel={`${ratingLabel}, ${intervalLabel}`}
              accessibilityState={{ disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={() => {
                void Haptics.impactAsync(
                  rating === 'AGAIN' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light,
                ).catch(() => undefined);
                onRate(rating);
              }}
              style={stackedGrid ? { width: singleColumn ? '100%' : '48%', flexGrow: 1 } : { flex: 1, minWidth: 0 }}
              className={cn(
                stackedGrid
                  ? 'min-h-12 items-center justify-center rounded-xl border px-2.5 py-1.5 active:opacity-80 disabled:opacity-50'
                  : 'min-h-[54px] min-w-0 flex-1 items-center justify-center rounded-xl border px-1.5 py-2 active:opacity-80 disabled:opacity-50',
                tone.container,
              )}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
                className={cn(stackedGrid ? 'text-center text-sm font-bold' : 'text-center text-xs font-bold', tone.label)}
              >
                {ratingLabel}
              </Text>
              <Text
                variant="micro"
                numeric
                numberOfLines={1}
                className={cn('text-center font-medium', tone.interval)}
              >
                {intervalLabel}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {onSkip || onMarkMastered ? (
        <View className="flex-row items-center justify-center gap-4 pt-0.5">
          {onSkip ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={onSkip}
              hitSlop={6}
              className="min-h-9 flex-row items-center gap-1 rounded-full px-3 py-1 active:bg-muted disabled:opacity-50"
            >
              <Icon icon={SkipForward} size="inline" tone="muted" accessible={false} />
              <Text variant="caption" numberOfLines={1} className="font-medium text-muted-foreground">
                {t('vocabularyFlashcards.skipCard')}
              </Text>
            </Pressable>
          ) : null}
          {onMarkMastered ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: Boolean(disabled) }}
              disabled={disabled}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                onMarkMastered();
              }}
              hitSlop={6}
              className="min-h-9 flex-row items-center gap-1 rounded-full px-3 py-1 active:bg-success-subtle disabled:opacity-50"
            >
              <Icon icon={Check} size="inline" tone="success" accessible={false} />
              <Text variant="caption" numberOfLines={1} className="font-semibold text-success">
                {t('vocabularyFlashcards.markMastered')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
