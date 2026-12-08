import * as Haptics from 'expo-haptics';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { FLASHCARD_RATINGS, type FlashcardRating, type IntervalPreviews } from '../flashcard-types';

const RATING_STYLES: Record<
  FlashcardRating,
  { container: string; label: string; interval: string }
> = {
  AGAIN: {
    container: 'border-destructive/25 bg-destructive-subtle/80',
    label: 'text-destructive-subtle-foreground',
    interval: 'text-destructive-subtle-foreground/75',
  },
  HARD: {
    container: 'border-warning/25 bg-warning-subtle/80',
    label: 'text-warning-subtle-foreground',
    interval: 'text-warning-subtle-foreground/75',
  },
  GOOD: {
    container: 'border-primary/35 bg-primary-subtle',
    label: 'text-primary-subtle-foreground',
    interval: 'text-primary-subtle-foreground/80',
  },
  EASY: {
    container: 'border-success/25 bg-success-subtle/80',
    label: 'text-success-subtle-foreground',
    interval: 'text-success-subtle-foreground/75',
  },
};

export function SrsRatingBar({
  previews,
  disabled,
  flowing = false,
  onRate,
}: {
  previews?: IntervalPreviews | null;
  disabled?: boolean;
  flowing?: boolean;
  onRate: (rating: FlashcardRating) => void;
}) {
  const { t } = useTranslation('mobile');

  return (
    <View className="flex-row flex-wrap gap-2 pt-1">
      {FLASHCARD_RATINGS.map((rating) => {
        const preview = previews?.[rating];
        const days = preview?.intervalDays ?? (rating === 'AGAIN' ? 1 : rating === 'HARD' ? 2 : rating === 'GOOD' ? 4 : 7);
        const ratingLabel = t(`vocabularyFlashcards.ratings.${rating}`);
        const intervalLabel = t('vocabularyFlashcards.interval', { days, count: days });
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
            style={{ width: flowing ? '100%' : '48%', flexGrow: 1 }}
            className={cn(
              'min-h-14 items-center justify-center rounded-2xl border px-3 py-2 active:opacity-80 disabled:opacity-50',
              tone.container,
            )}
          >
            <Text className={cn('text-sm font-bold', tone.label)}>{ratingLabel}</Text>
            <Text variant="caption" numeric className={cn('font-medium', tone.interval)}>
              {intervalLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
