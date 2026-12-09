import { Square, SquareCheck } from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { toeicPartKey } from '../toeic-presentation';
import type { ToeicPartBreakdown, ToeicSessionMode } from '../toeic-types';

function samePartSelection(current: readonly number[], target: readonly number[]): boolean {
  if (current.length !== target.length) return false;
  const set = new Set(current);
  return target.every((p) => set.has(p));
}

export const ToeicPartPresetBar = memo(function ToeicPartPresetBar({
  availableParts,
  selectedParts,
  requiredParts,
  onSelectParts,
}: {
  availableParts: readonly ToeicPartBreakdown[];
  selectedParts: readonly number[];
  requiredParts: readonly number[];
  onSelectParts: (parts: number[]) => void;
}) {
  const { t } = useTranslation('mobile');
  const presets = [
    [t('toeic.listening'), (part: number) => part <= 4],
    [t('toeic.reading'), (part: number) => part >= 5],
    ['Part 5', (part: number) => part === 5],
    [t('toeic.all'), () => true],
  ] as const;

  return (
    <View className="gap-2">
      <Text variant="h3">{t('toeic.chooseParts')}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="items-center gap-2 pr-2"
      >
        {presets.map(([label, matches]) => {
          const matched = availableParts.map(({ part }) => part).filter(matches);
          if (!matched.length) return null;
          const nextParts = [...new Set([...requiredParts, ...matched])];
          const isSelected = samePartSelection(selectedParts, nextParts);
          return (
            <Chip
              key={label}
              label={label}
              selected={isSelected}
              onPress={() => onSelectParts(nextParts)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
});

export const ToeicPartSection = memo(function ToeicPartSection({
  listening,
  rows,
  mode,
  selectedParts,
  requiredParts,
  headerRight,
  onTogglePart,
}: {
  listening: boolean;
  rows: readonly ToeicPartBreakdown[];
  mode: ToeicSessionMode;
  selectedParts: readonly number[];
  requiredParts: readonly number[];
  headerRight?: string;
  onTogglePart: (part: number) => void;
}) {
  const { t } = useTranslation('mobile');
  if (!rows.length) return null;

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-baseline justify-between gap-x-2">
        <Text variant="h3">{t(listening ? 'toeic.listening' : 'toeic.reading')}</Text>
        {headerRight ? (
          <Text variant="caption" numeric className="text-muted-foreground">
            {headerRight}
          </Text>
        ) : null}
      </View>

      <View className="overflow-hidden rounded-xl border border-border/75 bg-surface">
        {rows.map(({ part, questionCount, groupCount }, rowIndex) => {
          const selected = selectedParts.includes(part);
          const lockedRequired = requiredParts.includes(part);
          const isLast = rowIndex === rows.length - 1;
          const caption = groupCount
            ? t('toeic.partCount', { count: questionCount, groups: groupCount })
            : t('toeic.questionCount', { count: questionCount });

          const rowContent = (
            <>
              {mode === 'DRILL' ? (
                <Icon icon={selected ? SquareCheck : Square} tone={selected ? 'primary' : 'muted'} />
              ) : null}
              <View
                className={cn(
                  'h-8 w-8 shrink-0 items-center justify-center rounded-md',
                  mode === 'DRILL' && selected ? 'bg-primary-subtle' : 'bg-muted',
                )}
              >
                <Text
                  variant="caption"
                  numeric
                  className={cn(
                    'font-bold',
                    mode === 'DRILL' && selected ? 'text-primary' : 'text-foreground',
                  )}
                >
                  {`P${part}`}
                </Text>
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="body" className="font-semibold text-foreground" numberOfLines={2}>
                  {t(toeicPartKey(part))}
                </Text>
                <Text variant="caption" numeric className="text-muted-foreground">
                  {caption}
                </Text>
              </View>
            </>
          );

          return mode === 'DRILL' ? (
            <Pressable
              key={part}
              accessibilityRole="checkbox"
              accessibilityLabel={t(toeicPartKey(part))}
              accessibilityState={{ checked: selected, disabled: lockedRequired }}
              disabled={lockedRequired}
              className={cn(
                'min-h-14 flex-row items-center gap-3 px-3.5 py-3 active:opacity-80',
                !isLast && 'border-b border-border/45',
                selected && 'bg-primary-subtle/25',
              )}
              onPress={() => onTogglePart(part)}
            >
              {rowContent}
            </Pressable>
          ) : (
            <View
              key={part}
              className={cn(
                'min-h-14 flex-row items-center gap-3 px-3.5 py-3',
                !isLast && 'border-b border-border/45',
              )}
            >
              {rowContent}
            </View>
          );
        })}
      </View>
    </View>
  );
});
