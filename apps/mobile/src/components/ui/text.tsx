import type { ComponentProps } from 'react';
import { Text as RNText } from 'react-native';
import { cn } from '../../lib/utils';

const variantClasses = {
  display: 'text-[26px]/[38px] font-bold tracking-tight text-foreground',
  h1: 'text-[22px]/[32px] font-bold text-foreground',
  h2: 'text-[18px]/[27px] font-semibold text-foreground',
  h3: 'text-[16px]/[24px] font-semibold text-foreground',
  body: 'text-[14px]/[21px] text-foreground',
  caption: 'text-[12px]/[18px] text-muted-foreground',
  micro: 'text-[11px]/[17px] text-muted-foreground',
  eyebrow: 'text-[11px]/[17px] font-bold uppercase tracking-wider text-primary',
} as const;

const variantAliases = {
  default: 'body',
  title: 'h2',
  subtitle: 'h3',
} as const;

export type TextVariant = keyof typeof variantClasses | keyof typeof variantAliases;
export type TextFont = 'sans' | 'display' | 'comparison';

export type TextProps = ComponentProps<typeof RNText> & {
  variant?: TextVariant;
  font?: TextFont;
  numeric?: boolean;
};

const fontClasses: Record<TextFont, string> = {
  sans: 'font-sans',
  display: 'font-display',
  comparison: 'font-comparison',
};

export function Text({ className, variant = 'body', font = 'sans', numeric = false, style, ...props }: TextProps) {
  const resolvedVariant = variant === 'default' || variant === 'title' || variant === 'subtitle'
    ? variantAliases[variant]
    : variant;
  return (
    <RNText
      className={cn(fontClasses[font], variantClasses[resolvedVariant], className)}
      style={[{ includeFontPadding: false, fontVariant: numeric ? ['tabular-nums'] : undefined }, style]}
      {...props}
    />
  );
}
