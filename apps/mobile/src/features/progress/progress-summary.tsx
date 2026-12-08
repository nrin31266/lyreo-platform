import { Badge, ChevronRight, Flame, Gem } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View, useWindowDimensions } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { layout } from '@/theme';

export type GamificationSummary = {
  currentStreak: number;
  level: number;
  diamondBalance: number;
};

export function ProgressSummary({ summary, onPress }: {
  summary: GamificationSummary;
  onPress?: () => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const { fontScale } = useWindowDimensions();
  const [width, setWidth] = useState(0);
  const stacked = (width > 0 && width < 280) || fontScale >= layout.largeTextScale;
  const number = new Intl.NumberFormat(i18n.resolvedLanguage);
  const compact = new Intl.NumberFormat(i18n.resolvedLanguage, { notation: 'compact', maximumFractionDigits: 1 });
  const metrics = [
    { icon: Flame, tone: summary.currentStreak > 0 ? 'warning' : 'muted', value: summary.currentStreak, label: 'home.streakLabel', spoken: 'home.metricStreak' },
    { icon: Gem, tone: 'accent', value: summary.diamondBalance, label: 'home.diamondsLabel', spoken: 'home.metricDiamonds' },
    { icon: Badge, tone: 'primary', value: summary.level, label: 'home.levelLabel', spoken: 'home.metricLevel' },
  ] as const;
  const content = (
    <View
      className="min-h-12 flex-row items-center gap-2 border-b border-border py-1"
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      <View className={cn('min-w-0 flex-1 gap-2', !stacked && 'flex-row')}>
        {metrics.map(({ icon, tone, value, label, spoken }) => (
          <View key={label} className={cn('min-w-0 gap-1', stacked ? 'flex-row flex-wrap items-center justify-between' : 'flex-1')}>
            <View className="min-w-0 flex-row items-center gap-1.5">
              <Icon icon={icon} tone={tone} size="inline" />
              <Text variant="body" numeric className="shrink font-semibold">
                {spoken === 'home.metricDiamonds' ? compact.format(value) : number.format(value)}
              </Text>
            </View>
            <Text variant="caption">{t(label)}</Text>
          </View>
        ))}
      </View>
      {onPress ? <Icon icon={ChevronRight} tone="muted" size="inline" /> : null}
    </View>
  );
  if (!onPress) return content;

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={metrics.map(({ spoken, value }) => t(spoken, { value: number.format(value) })).join(', ')}
      accessibilityHint={t('tabs.learnProgressCta')}
      onPress={onPress}
    >
      {content}
    </AnimatedPressable>
  );
}
