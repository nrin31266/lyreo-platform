import type { LucideIcon, LucideProps } from 'lucide-react-native';
import type { ThemeColors } from '../../theme';
import { iconSize } from '../../theme';
import { useSafeThemeColors } from './use-safe-theme';

export type IconTone =
  | 'foreground'
  | 'muted'
  | 'primary'
  | 'primaryForeground'
  | 'accent'
  | 'success'
  | 'warning'
  | 'destructive'
  | 'info';

export type IconProps = Omit<LucideProps, 'color' | 'size'> & {
  icon: LucideIcon;
  tone?: IconTone;
  color?: string;
  size?: keyof typeof iconSize | number;
};

export function Icon({
  icon: IconComponent,
  tone = 'foreground',
  color,
  size = 'control',
  strokeWidth = 2,
  ...props
}: IconProps) {
  const colors = useSafeThemeColors();
  const resolvedColor = color ?? toneMap(colors, tone);
  const resolvedSize = typeof size === 'number' ? size : iconSize[size];
  return <IconComponent size={resolvedSize} strokeWidth={strokeWidth} color={resolvedColor} accessible={false} importantForAccessibility="no" {...props} />;
}

function toneMap(colors: ThemeColors, tone: IconTone): string {
  switch (tone) {
    case 'muted':
      return colors.mutedForeground;
    case 'primary':
      return colors.primary;
    case 'primaryForeground':
      return colors.primaryForeground;
    case 'accent':
      return colors.accent;
    case 'success':
      return colors.success;
    case 'warning':
      return colors.warning;
    case 'destructive':
      return colors.destructive;
    case 'info':
      return colors.info;
    case 'foreground':
    default:
      return colors.foreground;
  }
}
