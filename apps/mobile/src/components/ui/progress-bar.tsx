import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type ProgressTone = 'primary' | 'accent' | 'success' | 'warning' | 'destructive';

export type ProgressBarProps = {
  value: number;
  tone?: ProgressTone;
  accessibilityLabel?: string;
  className?: string;
};

const fillClasses: Record<ProgressTone, string> = {
  primary: 'bg-primary',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
  destructive: 'bg-destructive',
};

export function ProgressBar({ value, tone = 'primary', accessibilityLabel, className }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(clamped) }}
      className={cn('h-2 overflow-hidden rounded-pill bg-muted', className)}
    >
      <View
        className={cn('h-full rounded-pill', fillClasses[tone])}
        style={{ width: `${clamped}%` }}
      />
    </View>
  );
}
