import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type DifficultyToneSpec = {
  tone: BadgeTone;
  barClass: string;
};

const LEVEL_SPECS: Readonly<Record<number, DifficultyToneSpec>> = {
  1: { tone: 'success', barClass: 'bg-success' },
  2: { tone: 'info', barClass: 'bg-info' },
  3: { tone: 'primary', barClass: 'bg-primary' },
  4: { tone: 'warning', barClass: 'bg-warning' },
  5: { tone: 'destructive', barClass: 'bg-destructive' },
};

const BAR_HEIGHT_CLASSES_MD = ['h-1.5', 'h-2', 'h-2.5', 'h-3', 'h-3.5'] as const;
const BAR_HEIGHT_CLASSES_SM = ['h-1', 'h-1.5', 'h-2', 'h-2.5', 'h-3'] as const;

export function DifficultyStrengthBars({
  level,
  size = 'md',
}: {
  level?: number | null;
  size?: 'sm' | 'md';
}) {
  if (typeof level !== 'number' || level < 1 || level > 5) return null;
  const spec = LEVEL_SPECS[level] ?? LEVEL_SPECS[3];
  const barWidth = size === 'sm' ? 'w-0.5' : 'w-1.5';
  const heightClasses = size === 'sm' ? BAR_HEIGHT_CLASSES_SM : BAR_HEIGHT_CLASSES_MD;

  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      className="flex-row items-end gap-0.5"
    >
      {heightClasses.map((heightClass, index) => (
        <View
          key={heightClass}
          className={cn(
            'rounded-full',
            barWidth,
            heightClass,
            index < level ? spec.barClass : 'bg-muted',
          )}
        />
      ))}
    </View>
  );
}

export function DifficultyLevelBadge({
  level,
  label,
  showBars = true,
}: {
  level?: number | null;
  label?: string;
  showBars?: boolean;
}) {
  const { t } = useTranslation('mobile');
  if (typeof level !== 'number' || level < 1 || level > 5) return null;
  const spec = LEVEL_SPECS[level] ?? LEVEL_SPECS[3];
  const resolvedLabel =
    label ??
    t(`assessment.difficulty.levels.${level}` as `assessment.difficulty.levels.${1 | 2 | 3 | 4 | 5}`);

  return (
    <Badge
      tone={spec.tone}
      label={resolvedLabel}
      icon={showBars ? <DifficultyStrengthBars level={level} size="sm" /> : undefined}
    />
  );
}
