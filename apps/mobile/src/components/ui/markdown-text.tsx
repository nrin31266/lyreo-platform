import { useMemo } from 'react';
import { View } from 'react-native';
import { type MarkedStyles, useMarkdown } from 'react-native-marked';
import { typography } from '@/theme';
import { useSafeThemeColors } from './use-safe-theme';

type MarkdownTextProps = {
  value: string;
  className?: string;
};

const font = { fontFamily: typography.fontFamily.sans, includeFontPadding: false };
const body = { ...font, fontSize: 14, lineHeight: 20 };
const smallHeading = { ...font, fontSize: 16, lineHeight: 22 };

const styles: MarkedStyles = {
  text: body,
  strong: body,
  em: body,
  strikethrough: body,
  link: body,
  li: body,
  codespan: body,
  codeText: body,
  h1: { ...font, fontSize: 22, lineHeight: 30 },
  h2: { ...font, fontSize: 18, lineHeight: 25 },
  h3: smallHeading,
  h4: smallHeading,
  h5: smallHeading,
  h6: smallHeading,
  paragraph: { paddingVertical: 3 },
  blockquote: { borderLeftWidth: 1, paddingLeft: 10 },
};

export function MarkdownText({ value, className }: MarkdownTextProps) {
  const colors = useSafeThemeColors();
  const theme = useMemo(() => ({
    colors: {
      code: colors.muted,
      link: colors.primary,
      text: colors.foreground,
      border: colors.border,
    },
  }), [colors]);
  const nodes = useMarkdown(value, { theme, styles });

  return <View className={className}>{nodes}</View>;
}
