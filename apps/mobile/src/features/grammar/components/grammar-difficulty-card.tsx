import { ChevronRight, Play } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { DifficultyStrengthBars } from '@/features/assessment/components/difficulty-level-badge';
import { cn } from '@/lib/utils';
import { difficultyLevelTitle } from '../grammar-presentation';
import type { GrammarDifficultyLevel } from '../grammar-types';

type GrammarDifficultyCardProps = {
  item: GrammarDifficultyLevel;
  onPress: (item: GrammarDifficultyLevel) => void;
  onQuickStart?: (item: GrammarDifficultyLevel) => void;
  grouped?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
};

export const GrammarDifficultyCard = memo(function GrammarDifficultyCard({
  item,
  onPress,
  onQuickStart,
  grouped = false,
  isFirst = false,
  isLast = false,
}: GrammarDifficultyCardProps) {
  const { t, i18n } = useTranslation('mobile');
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 360;
  const label = difficultyLevelTitle(item, i18n.language);
  const fallbackDescKey =
    item.level >= 1 && item.level <= 5
      ? (`grammar.difficultyDescriptions.${item.level}` as `grammar.difficultyDescriptions.${1 | 2 | 3 | 4 | 5}`)
      : null;
  const localized = fallbackDescKey ? t(fallbackDescKey) : null;
  const description = i18n.language.startsWith('vi')
    ? item.descriptionVi?.trim() || localized
    : localized;

  return (
    <View
      className={cn(
        'min-h-[64px] bg-surface px-3.5 py-2.5',
        stacked ? 'gap-2' : 'flex-row items-center gap-3',
        grouped
          ? cn(
              'border-x border-border/70',
              isFirst && 'rounded-t-lg border-t',
              isLast && 'mb-2 rounded-b-lg border-b',
              !isLast && 'border-b border-border/40',
            )
          : 'mb-2 rounded-lg border border-border/70',
      )}
    >
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={t('grammar.a11y.difficultyRow', {
          level: item.level,
          name: label,
          count: item.questionCount,
        })}
        onPress={() => onPress(item)}
        className={cn('min-h-11 flex-row items-center gap-3', !stacked && 'min-w-0 flex-1')}
      >
        <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted/70">
          <DifficultyStrengthBars level={item.level} />
        </View>

        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="body" className="font-semibold text-foreground">
            {`${t('grammar.levelPrefix', { level: item.level })} · ${label}`}
          </Text>
          <Text variant="caption" numeric className="font-medium text-muted-foreground">
            {t('grammar.questionCount', { count: item.questionCount })}
          </Text>
          {description ? (
            <Text variant="caption" numberOfLines={2}>
              {description}
            </Text>
          ) : null}
        </View>
      </AnimatedPressable>

      {onQuickStart && item.questionCount > 0 ? (
        <Button
          size="sm"
          variant="soft"
          shape="pill"
          className="shrink-0 px-3"
          leftIcon={<Icon icon={Play} size="inline" tone="primary" />}
          onPress={() => onQuickStart(item)}
        >
          {t('grammar.quickStartCount', { count: Math.min(10, item.questionCount) })}
        </Button>
      ) : !stacked ? (
        <Icon
          icon={ChevronRight}
          size="inline"
          tone="muted"
          accessible={false}
          importantForAccessibility="no"
        />
      ) : null}
    </View>
  );
});
