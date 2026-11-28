import { View } from 'react-native';
import { cn } from '../../lib/utils';

export type ProgressBarProps = {
  value: number;
  tone?: 'primary' | 'accent' | 'success' | 'warning';
  className?: string;
};

const fillClasses: Record<NonNullable<ProgressBarProps['tone']>, string> = {
  primary: 'bg-primary',
  accent: 'bg-accent',
  success: 'bg-success',
  warning: 'bg-warning',
};

export function ProgressBar({ value, tone = 'primary', className }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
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
