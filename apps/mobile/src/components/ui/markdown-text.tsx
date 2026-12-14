import { type ReactNode, useMemo } from 'react';
import { Platform, ScrollView, StyleSheet, Text as NativeText, View } from 'react-native';
import { type MarkedStyles, Renderer, useMarkdown } from 'react-native-marked';
import { typography } from '@/theme';
import type { ThemeColors } from '@/theme/semantic';
import { useSafeThemeColors } from './use-safe-theme';

type MarkdownTextProps = {
  value: string;
  className?: string;
};

const monoFont = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });
const font = { fontFamily: typography.fontFamily.sans, includeFontPadding: false };
const body = { ...font, fontSize: 15, lineHeight: 22 };
const smallHeading = { ...font, fontSize: 16, lineHeight: 23 };

class TutorMarkdownRenderer extends Renderer {
  private readonly colors: ThemeColors;

  constructor(colors: ThemeColors) {
    super({ selectable: true });
    this.colors = colors;
  }

  override table(header: ReactNode[][], rows: ReactNode[][][]) {
    if (!header.length) return null;

    const renderCell = (content: ReactNode[], colIndex: number, isHeader: boolean) => (
      <View
        key={`${isHeader ? 'h' : 'c'}-${colIndex}`}
        style={{
          minWidth: 104,
          maxWidth: 220,
          paddingHorizontal: 10,
          paddingVertical: 8,
          borderLeftWidth: colIndex > 0 ? StyleSheet.hairlineWidth : 0,
          borderLeftColor: this.colors.border,
        }}
      >
        <NativeText
          selectable
          style={{
            ...font,
            fontSize: 13,
            lineHeight: 19,
            fontWeight: isHeader ? '700' : '400',
            color: this.colors.foreground,
          }}
        >
          {content}
        </NativeText>
      </View>
    );

    return (
      <ScrollView
        key={this.getKey()}
        horizontal
        nestedScrollEnabled
        showsHorizontalScrollIndicator
        style={{ marginVertical: 6 }}
      >
        <View
          style={{
            borderWidth: 1,
            borderColor: this.colors.border,
            borderRadius: 12,
            overflow: 'hidden',
            backgroundColor: this.colors.surface,
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: this.colors.muted,
              borderBottomWidth: 1,
              borderBottomColor: this.colors.border,
            }}
          >
            {header.map((cell, colIndex) => renderCell(cell, colIndex, true))}
          </View>
          {rows.map((row, rowIndex) => (
            <View
              key={`r-${rowIndex}`}
              style={{
                flexDirection: 'row',
                backgroundColor: rowIndex % 2 === 1 ? this.colors.background : this.colors.surface,
                borderTopWidth: rowIndex > 0 ? StyleSheet.hairlineWidth : 0,
                borderTopColor: this.colors.border,
              }}
            >
              {row.map((cell, colIndex) => renderCell(cell, colIndex, false))}
            </View>
          ))}
        </View>
      </ScrollView>
    );
  }
}

export function MarkdownText({ value, className }: MarkdownTextProps) {
  const colors = useSafeThemeColors();
  const renderer = useMemo(() => new TutorMarkdownRenderer(colors), [colors]);
  const theme = useMemo(() => ({
    colors: {
      code: colors.muted,
      link: colors.primary,
      text: colors.foreground,
      border: colors.border,
    },
  }), [colors]);
  const styles = useMemo<MarkedStyles>(() => ({
    text: { ...body, color: colors.foreground },
    strong: { ...body, fontWeight: '700', color: colors.foreground },
    em: { ...body, fontStyle: 'italic', color: colors.foreground },
    strikethrough: { ...body, textDecorationLine: 'line-through', color: colors.mutedForeground },
    link: { ...body, color: colors.primary, textDecorationLine: 'underline' },
    li: { ...body, color: colors.foreground },
    codespan: {
      fontFamily: monoFont,
      fontSize: 13,
      lineHeight: 19,
      backgroundColor: colors.muted,
      color: colors.foreground,
    },
    code: {
      backgroundColor: colors.muted,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
      marginVertical: 4,
    },
    codeText: {
      fontFamily: monoFont,
      fontSize: 13,
      lineHeight: 19,
      color: colors.foreground,
    },
    h1: { ...font, fontSize: 20, lineHeight: 28, fontWeight: '700', color: colors.foreground, marginTop: 6, marginBottom: 2 },
    h2: { ...font, fontSize: 17, lineHeight: 24, fontWeight: '700', color: colors.foreground, marginTop: 6, marginBottom: 2 },
    h3: { ...smallHeading, fontWeight: '700', color: colors.foreground, marginTop: 4, marginBottom: 2 },
    h4: { ...smallHeading, fontWeight: '600', color: colors.foreground },
    h5: { ...smallHeading, fontWeight: '600', color: colors.foreground },
    h6: { ...smallHeading, fontWeight: '600', color: colors.foreground },
    paragraph: { paddingVertical: 3 },
    blockquote: {
      borderLeftWidth: 3,
      borderLeftColor: colors.primary,
      backgroundColor: colors.muted,
      borderRadius: 6,
      paddingHorizontal: 10,
      paddingVertical: 6,
      marginVertical: 4,
    },
    hr: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginVertical: 8,
    },
  }), [colors]);

  const nodes = useMarkdown(value, { renderer, theme, styles });

  return <View className={className}>{nodes}</View>;
}
