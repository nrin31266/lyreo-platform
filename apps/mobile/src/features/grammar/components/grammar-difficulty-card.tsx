import { ChevronRight, Play } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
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
  const label = difficultyLevelTitle(item, i18n.language);
  const fallbackDescKey =
    item.level >= 1 && item.level <= 5
      ? (`grammar.difficultyDescriptions.${item.level}` as `grammar.difficultyDescriptions.${1 | 2 | 3 | 4 | 5}`)
      : null;
  const description =
    item.descriptionVi?.trim() || (fallbackDescKey ? t(fallbackDescKey) : null);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={t('grammar.a11y.difficultyRow', {
        level: item.level,
        name: label,
        count: item.questionCount,
      })}
      onPress={() => onPress(item)}
      className={cn(
        'min-h-[60px] flex-row items-center gap-3 bg-surface px-3.5 py-2.5',
        grouped
          ? cn(
              'border-x border-border/70',
              isFirst && 'rounded-t-2xl border-t',
              isLast && 'mb-2 rounded-b-2xl border-b',
              !isLast && 'border-b border-border/40',
            )
          : 'mb-2 rounded-2xl border border-border/70',
      )}
    >
      <View className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-surface-subtle">
        <DifficultyStrengthBars level={item.level} />
      </View>

      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Text variant="body" className="font-semibold text-foreground">
            {`${t('grammar.levelPrefix', { level: item.level })} · ${label}`}
          </Text>
          <Text variant="caption" numeric className="font-medium text-muted-foreground">
            {t('grammar.questionCount', { count: item.questionCount })}
          </Text>
        </View>
        {description ? (
          <Text variant="caption" numberOfLines={2}>
            {description}
          </Text>
        ) : null}
      </View>

      {onQuickStart && item.questionCount > 0 ? (
        <Button
          size="sm"
          variant="soft"
          shape="pill"
          className="shrink-0"
          leftIcon={<Icon icon={Play} size="inline" tone="primary" />}
          onPress={() => onQuickStart(item)}
        >
          {t('grammar.quickStartCount', { count: Math.min(10, item.questionCount) })}
        </Button>
      ) : (
        <Icon
          icon={ChevronRight}
          size="inline"
          tone="muted"
          accessible={false}
          importantForAccessibility="no"
        />
      )}
    </AnimatedPressable>
  );
});
