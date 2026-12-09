import { Fragment, memo, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, View, useWindowDimensions, type TextStyle } from 'react-native';
import type { WebView as WebViewType, WebViewMessageEvent } from 'react-native-webview';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import { isTokenHighlighted, tokenizePassageText, type HighlightSpan } from '../toeic-highlight';
import { layoutPassageTable, parseToeicPassage, type PassageNode } from '../toeic-html-parser';
import { buildToeicPassageHtmlDocument, safeJsonForScript, type PassageGapMarker } from '../toeic-passage-html';

type Marker = { label: string; tone?: 'selected' | 'correct' | 'wrong'; onPress?: () => void };
type Props = {
  html: string;
  part: number;
  fontSize: number;
  gaps?: Record<number, Marker>;
  highlightActive?: boolean;
  highlights?: readonly HighlightSpan[];
  highlightAnchor?: number | null;
  onTokenPress?: (tokenIndex: number) => void;
  onHighlightsChange?: (nextSpans: HighlightSpan[]) => void;
  flex?: boolean;
};

const IS_TEST_ENV = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);

export const ToeicHtmlPassage = memo(function ToeicHtmlPassage(props: Props) {
  if (Platform.OS === 'web' || IS_TEST_ENV) {
    return <FallbackPassage {...props} />;
  }
  return <WebViewPassage {...props} />;
});

function WebViewPassage({
  html,
  part,
  fontSize,
  gaps,
  highlightActive = false,
  highlights = [],
  onHighlightsChange,
  flex = false,
}: Props) {
  const NativeWebView = (require('react-native-webview') as typeof import('react-native-webview')).WebView;
  const colors = useSafeThemeColors();
  const webViewRef = useRef<WebViewType>(null);
  const [contentHeight, setContentHeight] = useState(220);
  const loadedRef = useRef(false);

  const gapsRef = useRef(gaps);
  gapsRef.current = gaps;
  const highlightsRef = useRef(highlights);
  highlightsRef.current = highlights;
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const highlightActiveRef = useRef(highlightActive);
  highlightActiveRef.current = highlightActive;
  const onHighlightsChangeRef = useRef(onHighlightsChange);
  onHighlightsChangeRef.current = onHighlightsChange;

  const serializableGaps = useMemo(() => {
    const out: Record<number, PassageGapMarker> = {};
    if (!gaps) return out;
    for (const [k, v] of Object.entries(gaps)) {
      out[Number(k)] = { label: v.label, tone: v.tone };
    }
    return out;
  }, [gaps]);

  const themeKey = `${colors.background}|${colors.surface}|${colors.foreground}|${colors.primary}|${colors.warningSubtle}`;
  const documentHtml = useMemo(
    () => {
      loadedRef.current = false;
      return buildToeicPassageHtmlDocument({
        html,
        part,
        fontSize: fontSizeRef.current,
        gaps: serializableGaps,
        highlights: highlightsRef.current,
        highlightActive: highlightActiveRef.current,
        theme: {
          background: colors.background,
          surface: colors.surface,
          foreground: colors.foreground,
          muted: colors.muted,
          mutedForeground: colors.mutedForeground,
          border: colors.border,
          primary: colors.primary,
          primarySubtle: colors.primarySubtle,
          success: colors.success,
          successSubtle: colors.successSubtle,
          destructive: colors.destructive,
          destructiveSubtle: colors.destructiveSubtle,
          warningSubtle: colors.warningSubtle,
        },
      });
    },
    // Rebuild HTML document only when source passage, part, or theme changes; incremental updates use JS injection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [html, part, themeKey],
  );

  useEffect(() => {
    if (!loadedRef.current) return;
    webViewRef.current?.injectJavaScript(`window.__setFontSize && window.__setFontSize(${fontSize}); true;`);
  }, [fontSize]);

  useEffect(() => {
    if (!loadedRef.current) return;
    webViewRef.current?.injectJavaScript(`window.__setHighlightActive && window.__setHighlightActive(${highlightActive ? 'true' : 'false'}); true;`);
  }, [highlightActive]);

  useEffect(() => {
    if (!loadedRef.current) return;
    webViewRef.current?.injectJavaScript(`window.__setHighlights && window.__setHighlights(${safeJsonForScript(highlights)}); true;`);
  }, [highlights]);

  useEffect(() => {
    if (!loadedRef.current) return;
    webViewRef.current?.injectJavaScript(`window.__setGaps && window.__setGaps(${safeJsonForScript(serializableGaps)}); true;`);
  }, [serializableGaps]);

  const syncAll = () => {
    loadedRef.current = true;
    webViewRef.current?.injectJavaScript(
      `window.__setFontSize && window.__setFontSize(${fontSizeRef.current});`
      + `window.__setHighlightActive && window.__setHighlightActive(${highlightActiveRef.current ? 'true' : 'false'});`
      + `window.__setHighlights && window.__setHighlights(${safeJsonForScript(highlightsRef.current)});`
      + `window.__setGaps && window.__setGaps(${safeJsonForScript(serializableGaps)}); true;`,
    );
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data) as
        | { type: 'gapPress'; number: number }
        | { type: 'highlightsChange'; spans: HighlightSpan[] }
        | { type: 'height'; height: number };
      if (payload.type === 'gapPress' && Number.isInteger(payload.number)) {
        gapsRef.current?.[payload.number]?.onPress?.();
      } else if (payload.type === 'highlightsChange' && Array.isArray(payload.spans)) {
        const sanitized = payload.spans
          .slice(0, 500)
          .filter(
            (span): span is HighlightSpan =>
              Boolean(span)
              && typeof span.start === 'number'
              && typeof span.end === 'number'
              && Number.isInteger(span.start)
              && Number.isInteger(span.end)
              && span.start >= 0
              && span.end >= 0,
          )
          .map((span) => ({
            start: Math.min(span.start, span.end),
            end: Math.max(span.start, span.end),
          }));
        onHighlightsChangeRef.current?.(sanitized);
      } else if (payload.type === 'height' && !flex && Number.isFinite(payload.height)) {
        setContentHeight(Math.max(120, payload.height));
      }
    } catch {
      // Ignore malformed bridge messages.
    }
  };

  const source = useMemo(() => ({ html: documentHtml }), [documentHtml]);

  return (
    <View className={flex ? 'min-h-0 flex-1' : undefined} style={flex ? undefined : { height: contentHeight }}>
      <NativeWebView
        ref={webViewRef}
        originWhitelist={['about:*']}
        onShouldStartLoadWithRequest={(request) => request.url === 'about:blank' || request.url.startsWith('about:')}
        source={source}
        javaScriptEnabled
        domStorageEnabled={false}
        scrollEnabled={flex}
        nestedScrollEnabled
        showsVerticalScrollIndicator={flex}
        showsHorizontalScrollIndicator={false}
        overScrollMode="never"
        onLoadEnd={syncAll}
        onMessage={handleMessage}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      />
    </View>
  );
}

type Element = Extract<PassageNode, { kind: 'element' }>;
type RenderOptions = {
  fontSize: number;
  gaps?: Record<number, Marker>;
  highlightActive: boolean;
  highlights?: readonly HighlightSpan[];
  highlightAnchor: number | null;
  onTokenPress?: (tokenIndex: number) => void;
  tokenStarts: Map<PassageNode, number>;
  warningSubtleColor: string;
  foregroundColor: string;
};

const INLINE = new Set(['span', 'b', 'strong', 'i', 'em', 'u', 'small', 'sup', 'sub', 'br']);
const markerTone = {
  selected: 'bg-primary-subtle text-primary',
  correct: 'bg-success-subtle text-success',
  wrong: 'bg-destructive-subtle text-destructive',
};

const FallbackPassage = memo(function FallbackPassage({
  html,
  part,
  fontSize,
  gaps,
  highlightActive = false,
  highlights,
  highlightAnchor = null,
  onTokenPress,
}: Props) {
  const colors = useSafeThemeColors();
  const gapNumbers = Object.keys(gaps ?? {}).map(Number);
  const gapKey = gapNumbers.join(',');
  const nodes = useMemo(() => parseToeicPassage(html, {
    gaps: gapKey ? gapKey.split(',').map(Number) : undefined,
    markInsertions: part === 7,
  }), [html, part, gapKey]);
  const tokenStarts = useMemo(() => {
    const starts = new Map<PassageNode, number>();
    let counter = 0;
    const walk = (list: PassageNode[]) => {
      for (const node of list) {
        if (node.kind === 'text') {
          starts.set(node, counter);
          counter += tokenizePassageText(node.text).filter((token) => token.isWord).length;
        } else if (node.kind === 'element') {
          walk(node.children);
        }
      }
    };
    walk(nodes);
    return starts;
  }, [nodes]);

  return (
    <View className="gap-3">
      <Blocks
        nodes={nodes}
        fontSize={fontSize}
        gaps={gaps}
        highlightActive={highlightActive}
        highlights={highlights}
        highlightAnchor={highlightAnchor}
        onTokenPress={onTokenPress}
        tokenStarts={tokenStarts}
        warningSubtleColor={colors.warningSubtle}
        foregroundColor={colors.foreground}
      />
    </View>
  );
});

function Inline({ node, options, pre }: { node: PassageNode; options: RenderOptions; pre: boolean }) {
  if (node.kind === 'text') {
    const normalized = pre ? node.text : node.text.replace(/[ \t\r\n]+/g, ' ');
    const hasHighlight = Boolean(options.highlights && options.highlights.length > 0);
    if (!options.highlightActive && !hasHighlight) {
      return normalized;
    }
    const tokens = tokenizePassageText(normalized);
    let tokenIndex = options.tokenStarts.get(node) ?? 0;
    const highlightStyle = {
      backgroundColor: options.warningSubtleColor,
      color: options.foregroundColor,
    };

    if (options.highlightActive) {
      // Edit mode: one tappable span per word (only while the highlighter is on).
      return tokens.map((part, idx) => {
        if (!part.isWord) return <Fragment key={idx}>{part.text}</Fragment>;
        const current = tokenIndex++;
        const isAnchor = options.highlightAnchor === current;
        const isHighlighted = isTokenHighlighted(options.highlights, current);
        return (
          <Text
            key={idx}
            onPress={options.onTokenPress ? () => options.onTokenPress!(current) : undefined}
            style={isAnchor
              ? { ...highlightStyle, fontWeight: '700', textDecorationLine: 'underline' }
              : isHighlighted ? highlightStyle : undefined}
          >
            {part.text}
          </Text>
        );
      });
    }

    // Read mode: merge consecutive words into a few runs, so long passages stay light.
    const pieces = tokens.map((part) => ({
      text: part.text,
      isWord: part.isWord,
      lit: part.isWord ? isTokenHighlighted(options.highlights, tokenIndex++) : false,
    }));
    // Whitespace between two highlighted words stays highlighted so the phrase is continuous.
    pieces.forEach((piece, i) => {
      if (!piece.isWord) piece.lit = Boolean(pieces[i - 1]?.lit && pieces[i + 1]?.lit);
    });
    const runs: { text: string; lit: boolean }[] = [];
    for (const piece of pieces) {
      const last = runs[runs.length - 1];
      if (last && last.lit === piece.lit) last.text += piece.text;
      else runs.push({ text: piece.text, lit: piece.lit });
    }
    const firstWord = options.tokenStarts.get(node) ?? 0;
    let runStart = firstWord;
    return runs.map((run, i) => {
      const key = `${i}`;
      const first = runStart;
      runStart += run.text.split(/\s+/).filter(Boolean).length;
      return run.lit ? (
        <Text
          key={key}
          style={highlightStyle}
          onPress={options.onTokenPress ? () => options.onTokenPress!(first) : undefined}
        >
          {run.text}
        </Text>
      ) : (
        <Fragment key={key}>{run.text}</Fragment>
      );
    });
  }
  if (node.kind !== 'element') {
    const config = node.kind === 'gap' ? options.gaps?.[node.number] : undefined;
    return <Text
      className={config?.tone ? markerTone[config.tone] : node.kind === 'gap' ? 'bg-muted font-semibold' : markerTone.selected}
      style={{ fontSize: options.fontSize }}
      onPress={config?.onPress}
      accessibilityRole={config?.onPress ? 'button' : undefined}
    >{config?.label ?? `[${node.number}]`}</Text>;
  }
  if (node.tag === 'br') return '\n';
  const style: TextStyle = {};
  if (node.tag === 'b' || node.tag === 'strong') style.fontWeight = '700';
  if (node.tag === 'i' || node.tag === 'em') style.fontStyle = 'italic';
  if (node.tag === 'u') style.textDecorationLine = 'underline';
  if (['small', 'sup', 'sub'].includes(node.tag)) {
    style.fontSize = Math.max(10, Math.round(options.fontSize * 0.78));
  }
  if (node.tag === 'sup') style.lineHeight = Math.round(options.fontSize * 1.1);
  if (node.tag === 'sub') style.lineHeight = Math.round(options.fontSize * 1.65);
  return <Text style={style}>{node.children.map((child, index) =>
    <Inline key={index} node={child} options={options} pre={pre || Boolean(node.pre)} />)}</Text>;
}

function Blocks({
  nodes,
  pre = false,
  align,
  ...options
}: RenderOptions & {
  nodes: PassageNode[];
  pre?: boolean;
  align?: Element['align'];
}) {
  const runs: (Element | PassageNode[])[] = [];
  let inline: PassageNode[] = [];
  const flush = () => {
    if (inline.some((node) => node.kind !== 'text' || node.text.trim())) runs.push(inline);
    inline = [];
  };
  for (const node of nodes) {
    if (node.kind !== 'element' || INLINE.has(node.tag)) {
      inline.push(node);
    } else {
      flush();
      runs.push(node);
    }
  }
  flush();
  return runs.map((run, index) => Array.isArray(run) ? (
    <Text
      key={index}
      selectable={false}
      style={{ fontSize: options.fontSize, lineHeight: options.fontSize * 1.5, textAlign: align }}
      className={pre ? 'font-mono' : undefined}
    >
      {run.map((node, at) => <Inline key={at} node={node} options={options} pre={pre} />)}
    </Text>
  ) : <Block key={index} node={run} pre={pre} align={align} {...options} />);
}

function Block({
  node,
  pre,
  align,
  ...rest
}: RenderOptions & { node: Element; pre: boolean; align?: Element['align'] }) {
  const options = { ...rest, pre: pre || node.pre, align: node.align ?? align };
  if (node.tag === 'table') return <PassageTable table={node} {...options} />;
  if (node.tag === 'hr') return <View className="h-px bg-border" />;
  if (node.tag === 'ol' || node.tag === 'ul') {
    return <View className="gap-2">{node.children.filter((child): child is Element => child.kind === 'element' && child.tag === 'li')
      .map((item, index) => <View key={index} className="flex-row gap-2">
        <Text style={{ fontSize: rest.fontSize }}>{node.tag === 'ol' ? `${index + 1}.` : '•'}</Text>
        <View className="min-w-0 flex-1"><Blocks nodes={item.children} {...options} /></View>
      </View>)}</View>;
  }
  if (/^h[1-4]$/.test(node.tag)) {
    const headingSize = Math.round(rest.fontSize + (5 - Number(node.tag[1])) * 2);
    return <Text
      selectable={false}
      accessibilityRole="header"
      className="font-bold"
      style={{ fontSize: headingSize, lineHeight: Math.round(headingSize * 1.35), textAlign: options.align }}
    >
      {node.children.map((child, index) => <Inline key={index} node={child} options={rest} pre={Boolean(options.pre)} />)}
    </Text>;
  }
  const content = <Blocks nodes={node.children} {...options} />;
  if (node.tag === 'blockquote' || node.tag === 'pre') {
    return <View className="rounded-md bg-muted p-2">{content}</View>;
  }
  return <View className="gap-2">{content}</View>;
}

function PassageTable({ table, ...options }: RenderOptions & { table: Element }) {
  const { fontSize } = options;
  const grid = useMemo(() => layoutPassageTable(table), [table]);
  const [measured, setMeasured] = useState<Record<number, number>>({});
  useEffect(() => {
    setMeasured({});
  }, [fontSize]);
  const { fontScale } = useWindowDimensions();
  const width = Math.max(112, fontSize * 7) * (fontScale ?? 1);
  const heights = Array.from({ length: grid.rows }, () => fontSize * 2 + 12);
  grid.cells.forEach(({ row, rowSpan }, index) => {
    const previous = heights.slice(row, row + rowSpan).reduce((a, b) => a + b, 0);
    const last = row + rowSpan - 1;
    heights[last] = (heights[last] ?? 0) + Math.max(0, (measured[index] ?? 0) - previous);
  });
  const offsets = [0];
  for (const height of heights) offsets.push((offsets.at(-1) ?? 0) + height);
  return (
    <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator>
      <View className="bg-surface" style={{ width: grid.columns * width, height: offsets.at(-1) }}>
        {grid.cells.map(({ node, column, row, colSpan, rowSpan }, index) => (
          <View key={index} className={node.tag === 'th' ? 'absolute border border-border bg-muted' : 'absolute border border-border'}
            style={{ left: column * width, top: offsets[row], width: colSpan * width,
              minHeight: (offsets[row + rowSpan] ?? 0) - (offsets[row] ?? 0) }}>
            <View className="p-2" onLayout={(event) => {
              const height = Math.ceil(event.nativeEvent.layout.height) + 2;
              setMeasured((previous) => previous[index] === height ? previous : { ...previous, [index]: height });
            }}>
              <Blocks nodes={node.children} {...options} pre={node.pre} align={node.align} />
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}
