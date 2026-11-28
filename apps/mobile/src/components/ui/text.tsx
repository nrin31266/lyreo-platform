import type { ComponentProps } from 'react';
import { Text as RNText } from 'react-native';
import { cn } from '../../lib/utils';

export type TextVariant = 'default' | 'display' | 'title' | 'subtitle' | 'caption' | 'eyebrow';
export type TextFont = 'sans' | 'display' | 'comparison';

export type TextProps = ComponentProps<typeof RNText> & {
  variant?: TextVariant;
  font?: TextFont;
};

const variantClasses: Record<TextVariant, string> = {
  default: 'text-base text-foreground',
  display: 'text-3xl font-bold tracking-tight text-foreground',
  title: 'text-xl font-bold text-foreground',
  subtitle: 'text-base font-semibold text-foreground',
  caption: 'text-xs text-muted-foreground',
  eyebrow: 'text-xs font-bold uppercase tracking-wider text-primary',
};

const fontClasses: Record<TextFont, string> = {
  sans: 'font-sans',
  display: 'font-display',
  comparison: 'font-comparison',
};

export function Text({ className, variant = 'default', font = 'sans', ...props }: TextProps) {
  return (
    <RNText
      className={cn(fontClasses[font], variantClasses[variant], className)}
      {...props}
    />
  );
}
