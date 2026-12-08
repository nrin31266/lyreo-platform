import { Calendar, ChevronRight } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { DifficultyLevelBadge } from '@/features/assessment/components/difficulty-level-badge';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { cn } from '@/lib/utils';
import { grammarDescription, grammarTitle } from '../grammar-presentation';
import type { GrammarCatalogItem } from '../grammar-types';
import {
  GrammarBankTile,
  GrammarSubtopicTile,
  GrammarTopicIcon,
} from './grammar-topic-icon';

type GrammarCatalogRowProps = {
  item: GrammarCatalogItem;
  locked: boolean;
  onPress: (item: GrammarCatalogItem) => void;
  rightSlot?: React.ReactNode;
  grouped?: boolean;
  isFirst?: boolean;
  isLast?: boolean;
};

export const GrammarCatalogRow = memo(function GrammarCatalogRow({
  item,
  locked,
  onPress,
  rightSlot,
  grouped = false,
  isFirst = false,
  isLast = false,
}: GrammarCatalogRowProps) {
  const { t, i18n } = useTranslation('mobile');
  const title = grammarTitle(item, i18n.language);
  const description = grammarDescription(item, i18n.language);
  const isPlus = item.accessMode === 'FEATURE';
  const isPracticeGroup = item.kind === 'topic' && (item.orderIndex ?? 0) > 10;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={t('grammar.a11y.catalogRow', {
        title,
        count: item.questionCount,
        state: locked ? t('grammar.lockedLabel') : t('grammar.availableLabel'),
      })}
      onPress={() => onPress(item)}
      className={cn(
        'min-h-16 flex-row items-center gap-3 bg-surface px-3.5 py-3',
        grouped
          ? cn(
              'border-x border-border/50',
              isFirst && 'rounded-t-[20px] border-t',
              isLast && 'mb-2 rounded-b-[20px] border-b',
              !isLast && 'border-b border-border/40',
            )
          : 'mb-2.5 rounded-[20px] border border-border/50',
        locked && 'opacity-85',
      )}
    >
      {item.kind === 'topic' ? (
        <GrammarTopicIcon
          iconName={item.icon}
          accent={isPracticeGroup}
          locked={locked}
        />
      ) : item.kind === 'bank' ? (
        <GrammarBankTile year={item.year} locked={locked} />
      ) : (
        <GrammarSubtopicTile
          index={Math.max(0, (item.orderIndex ?? 1) - 1)}
          difficultyLevel={item.difficultyLevel}
          locked={locked}
        />
      )}

      <View className="min-w-0 flex-1 gap-1">
        <Text variant="body" className="font-semibold text-foreground">
          {title}
        </Text>

        {description ? (
          <Text variant="caption" numberOfLines={2}>
            {description}
          </Text>
        ) : null}

        <View className="flex-row flex-wrap items-center gap-2">
          {isPlus ? <PlanBadge plan="PLUS" /> : null}
          {item.questionCount > 0 ? (
            <Text variant="caption" numeric className="text-muted-foreground">
              {t('grammar.questionCount', { count: item.questionCount })}
            </Text>
          ) : !locked ? (
            <Text variant="caption" className="text-muted-foreground">
              {t('grammar.comingSoonCount')}
            </Text>
          ) : null}
          {item.kind === 'bank' && item.year ? (
            <Badge
              tone="primary"
              label={String(item.year)}
              icon={
                <Icon
                  icon={Calendar}
                  size="inline"
                  tone="primary"
                  accessible={false}
                  importantForAccessibility="no"
                />
              }
            />
          ) : null}
          {item.kind === 'subtopic' && item.difficultyLevel ? (
            <DifficultyLevelBadge level={item.difficultyLevel} />
          ) : null}
        </View>
      </View>

      {rightSlot ?? (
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
