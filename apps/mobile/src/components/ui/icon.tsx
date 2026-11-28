import type { LucideIcon, LucideProps } from 'lucide-react-native';
import { useOptionalAppTheme } from '../../providers/AppThemeProvider';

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

export type IconProps = Omit<LucideProps, 'color'> & {
  icon: LucideIcon;
  tone?: IconTone;
  color?: string;
};

export function Icon({
  icon: IconComponent,
  tone = 'foreground',
  color,
  size = 20,
  strokeWidth = 2,
  ...props
}: IconProps) {
  const { colors } = useOptionalAppTheme();
  const resolvedColor = color ?? toneMap(colors, tone);
  return <IconComponent size={size} strokeWidth={strokeWidth} color={resolvedColor} {...props} />;
}

function toneMap(colors: ReturnType<typeof useOptionalAppTheme>['colors'], tone: IconTone): string {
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
