import { ChevronRight, Play } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import {
  DifficultyLevelBadge,
  DifficultyStrengthBars,
} from '@/features/assessment/components/difficulty-level-badge';
import { difficultyLevelTitle } from '../grammar-presentation';
import type { GrammarDifficultyLevel } from '../grammar-types';

type GrammarDifficultyCardProps = {
  item: GrammarDifficultyLevel;
  onPress: (item: GrammarDifficultyLevel) => void;
  onQuickStart?: (item: GrammarDifficultyLevel) => void;
};

export const GrammarDifficultyCard = memo(function GrammarDifficultyCard({
  item,
  onPress,
  onQuickStart,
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
      className="mb-2.5 min-h-16 flex-row items-center gap-3 rounded-2xl border border-border/60 bg-surface px-3.5 py-3 active:opacity-80"
    >
      <View className="h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-subtle">
        <DifficultyStrengthBars level={item.level} />
      </View>

      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-2">
          <DifficultyLevelBadge
            level={item.level}
            label={`${t('grammar.levelPrefix', { level: item.level })} · ${label}`}
          />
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
          variant="outline"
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
