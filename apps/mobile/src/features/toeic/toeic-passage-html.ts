import {
  isTokenHighlighted,
  tokenizePassageText,
  type HighlightSpan,
} from './toeic-highlight';
import { parseToeicPassage, type PassageNode } from './toeic-html-parser';

export type PassageGapMarker = {
  label: string;
  tone?: 'selected' | 'correct' | 'wrong';
};

export type PassageThemeTokens = {
  background: string;
  surface: string;
  foreground: string;
  muted: string;
  mutedForeground: string;
  border: string;
  primary: string;
  primarySubtle: string;
  success: string;
  successSubtle: string;
  destructive: string;
  destructiveSubtle: string;
  warningSubtle: string;
};

export function safeJsonForScript(value: unknown): string {
  const raw = JSON.stringify(value) ?? 'null';
  return raw
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const DOC_TYPE_LABELS: Record<string, string> = {
  email: 'Email',
  letter: 'Letter',
  memo: 'Memo',
  notice: 'Notice',
  article: 'Article',
  report: 'Report',
  webpage: 'Webpage',
  textmsg: 'Text Message',
  chat: 'Chat',
  jobad: 'Job Ad',
  advertisement: 'Advertisement',
  brochure: 'Brochure',
  form: 'Form',
  schedule: 'Schedule',
};

function findDocClass(nodes: PassageNode[]): string | null {
  for (const node of nodes) {
    if (node.kind !== 'element') continue;
    if (node.docClass && DOC_TYPE_LABELS[node.docClass]) return node.docClass;
    const nested = findDocClass(node.children);
    if (nested) return nested;
  }
  return null;
}

function detectDocType(nodes: PassageNode[], rawHtml: string): string | null {
  const fromNode = findDocClass(nodes);
  if (fromNode) return fromNode;
  if (/\b(To|From|Subject):/i.test(rawHtml)) return 'email';
  if (/\bMemo\b|\bMEMORANDUM\b/.test(rawHtml)) return 'memo';
  if (/\(\d{1,2}:\d{2}\s*(?:A\.M\.|P\.M\.|AM|PM)\)/i.test(rawHtml)) return 'textmsg';
  if (/\bDear\s+[A-Z]/.test(rawHtml)) return 'letter';
  return null;
}

const VALID_TAGS = new Set([
  'div', 'p', 'pre', 'span', 'strong', 'b', 'em', 'i', 'u', 'br', 'hr',
  'h1', 'h2', 'h3', 'h4', 'small', 'ul', 'ol', 'li', 'table', 'thead',
  'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col', 'sup', 'sub', 'blockquote',
]);

/**
 * Serializes sanitized TOEIC PassageNode AST into a self-contained HTML5 document
 * with word-indexed `<span class="w" data-i="...">` elements, Part 6 interactive
 * gap buttons, responsive tables, and incremental DOM highlight / font APIs.
 */
export function buildToeicPassageHtmlDocument({
  html,
  part,
  fontSize,
  gaps = {},
  highlights = [],
  highlightActive = false,
  highlightAnchor = null,
  theme,
}: {
  html: string;
  part: number;
  fontSize: number;
  gaps?: Record<number, PassageGapMarker>;
  highlights?: readonly HighlightSpan[];
  highlightActive?: boolean;
  highlightAnchor?: number | null;
  theme: PassageThemeTokens;
}): string {
  const gapNumbers = Object.keys(gaps).map(Number).filter((n) => !Number.isNaN(n));
  const nodes = parseToeicPassage(html, {
    gaps: gapNumbers,
    markInsertions: part === 7,
  });

  let wordIndex = 0;

  function renderNode(node: PassageNode, pre = false): string {
    if (node.kind === 'text') {
      const normalized = pre ? node.text : node.text.replace(/[ \t\r\n]+/g, ' ');
      const tokens = tokenizePassageText(normalized);
      return tokens
        .map((token) => {
          if (!token.isWord) {
            return escapeHtml(token.text);
          }
          const idx = wordIndex++;
          const lit = isTokenHighlighted(highlights, idx);
          const anchor = highlightAnchor === idx;
          const cls = anchor ? 'w hl anchor' : lit ? 'w hl' : 'w';
          return `<span class="${cls}" data-i="${idx}">${escapeHtml(token.text)}</span>`;
        })
        .join('');
    }

    if (node.kind === 'gap') {
      const config = gaps[node.number];
      const toneClass = config?.tone ? ` tone-${config.tone}` : '';
      const label = config?.label ?? `[${node.number}]`;
      return `<button type="button" class="gap${toneClass}" data-gap="${node.number}">${escapeHtml(label)}</button>`;
    }

    if (node.kind === 'marker') {
      return `<span class="ins">[${node.number}]</span>`;
    }
    if (node.kind !== 'element') {
      return '';
    }

    const tag = VALID_TAGS.has(node.tag) ? node.tag : 'div';
    if (tag === 'br' || tag === 'hr' || tag === 'col') {
      const spanAttr = tag === 'col' && node.colspan > 1 ? ` span="${node.colspan}"` : '';
      return `<${tag}${spanAttr}/>`;
    }

    const attrs: string[] = [];
    const classes: string[] = [];
    if (node.docClass) classes.push(`doc-${node.docClass}`);
    if (node.boxed) classes.push('boxed');
    if (classes.length > 0) {
      attrs.push(`class="${classes.join(' ')}"`);
    }
    if (node.align) {
      attrs.push(`style="text-align:${node.align}"`);
    }
    if ((tag === 'td' || tag === 'th') && node.colspan > 1) {
      attrs.push(`colspan="${node.colspan}"`);
    }
    if ((tag === 'td' || tag === 'th') && node.rowspan > 1) {
      attrs.push(`rowspan="${node.rowspan}"`);
    }

    const nextPre = pre || Boolean(node.pre);
    const inner = node.children.map((child) => renderNode(child, nextPre)).join('');
    const attrStr = attrs.length > 0 ? ` ${attrs.join(' ')}` : '';
    const rendered = `<${tag}${attrStr}>${inner}</${tag}>`;
    if (tag === 'table') {
      return `<div class="tbl-wrap">${rendered}</div>`;
    }
    return rendered;
  }

  const docType = detectDocType(nodes, html);
  const docLabel = docType ? DOC_TYPE_LABELS[docType] : null;
  const hasRootBox = nodes.some((node) => node.kind === 'element' && Boolean(node.boxed));
  const docSheetClass = docType ? `doc-sheet sheet-${docType}` : 'doc-sheet';
  const docSheetAttrs = hasRootBox ? `class="${docSheetClass}" data-has-box="1"` : `class="${docSheetClass}"`;
  const bodyHtml = nodes.map((node) => renderNode(node, false)).join('');
  const initialSpansJson = safeJsonForScript(highlights);
  const initialAnchorJson = safeJsonForScript(highlightAnchor);

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<style>
  :root {
    --bg: ${theme.background};
    --surface: ${theme.surface};
    --fg: ${theme.foreground};
    --muted: ${theme.muted};
    --muted-fg: ${theme.mutedForeground};
    --border: ${theme.border};
    --primary: ${theme.primary};
    --primary-subtle: ${theme.primarySubtle};
    --success: ${theme.success};
    --success-subtle: ${theme.successSubtle};
    --destructive: ${theme.destructive};
    --destructive-subtle: ${theme.destructiveSubtle};
    --hl-bg: ${theme.warningSubtle};
    --fs: ${fontSize}px;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    background: transparent;
    color: var(--fg);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: var(--fs);
    line-height: 1.55;
    word-wrap: break-word;
    -webkit-user-select: none;
    user-select: none;
  }
  body.hl-mode {
    -webkit-user-select: text;
    user-select: text;
  }
  #root { padding: 0 0 56px 0; }
  .doc-sheet {
    background: var(--surface);
    border: 1px solid var(--fg);
    border-radius: 2px;
    padding: 12px 13px 15px;
  }
  .doc-sheet[data-has-box="1"] {
    background: transparent;
    border: 0;
    border-radius: 0;
    padding: 0;
  }
  .doc-tag {
    display: inline-block;
    font-size: 0.7em;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted-fg);
    background: var(--muted);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 1px 6px;
    margin-bottom: 8px;
  }
  .boxed {
    border: 1px solid var(--fg);
    border-radius: 2px;
    background: var(--surface);
    padding: 12px 13px;
    margin: 0 0 10px 0;
  }
  .boxed:last-child {
    margin-bottom: 0;
  }
  .sheet-notice, .sheet-jobad, .sheet-advertisement {
    border-width: 1px;
  }
  .sheet-webpage {
    border-style: solid;
  }
  .doc-email .tbl-wrap:first-child td:first-child,
  .sheet-email .tbl-wrap:first-child td:first-child {
    width: 78px;
    color: var(--muted-fg);
    background: var(--muted);
    font-weight: 600;
  }
  p, div { margin: 0 0 0.65em 0; }
  p:last-child, div:last-child { margin-bottom: 0; }
  h1, h2, h3, h4 {
    margin: 0.35em 0 0.45em 0;
    font-weight: 700;
    line-height: 1.3;
    color: var(--fg);
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.25em;
  }
  h1 { font-size: 1.3em; } h2 { font-size: 1.16em; } h3 { font-size: 1.06em; } h4 { font-size: 1em; border-bottom: 0; padding-bottom: 0; }
  ul, ol { margin: 0.35em 0 0.65em 1.25em; padding: 0; }
  li { margin-bottom: 0.3em; }
  blockquote, pre {
    background: var(--muted);
    border-left: 3px solid var(--border);
    border-radius: 4px;
    padding: 8px 10px;
    margin: 0.4em 0 0.65em 0;
  }
  pre { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; white-space: pre-wrap; font-size: 0.92em; }
  hr { border: 0; border-top: 1px dashed var(--border); margin: 0.75em 0; }
  .tbl-wrap {
    width: 100%;
    overflow-x: auto;
    margin: 0.45em 0 0.75em 0;
    border: 0;
    border-radius: 0;
    -webkit-overflow-scrolling: touch;
  }
  table { border-collapse: collapse; width: 100%; min-width: 260px; background: var(--surface); font-size: 0.94em; }
  th, td { border: 1px solid var(--fg); padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: var(--muted); font-weight: 700; }
  .gap {
    display: inline-flex;
    align-items: center;
    font: inherit;
    font-weight: 600;
    color: var(--fg);
    background: var(--muted);
    border: 1px solid var(--border);
    border-radius: 6px;
    padding: 0 6px;
    margin: 0 2px;
    cursor: pointer;
  }
  .gap.tone-selected { background: var(--primary-subtle); color: var(--primary); border-color: var(--primary); }
  .gap.tone-correct { background: var(--success-subtle); color: var(--success); border-color: var(--success); }
  .gap.tone-wrong { background: var(--destructive-subtle); color: var(--destructive); border-color: var(--destructive); }
  .ins { background: var(--primary-subtle); color: var(--primary); font-weight: 600; border-radius: 4px; padding: 0 4px; }
  .w { border-radius: 3px; }
  .w.hl {
    background: var(--hl-bg);
    color: var(--fg);
    padding: 0 1px;
    -webkit-box-decoration-break: clone;
    box-decoration-break: clone;
  }
  .w.anchor {
    text-decoration: underline;
    font-weight: 700;
  }
</style>
</head>
<body class="${highlightActive ? 'hl-mode' : ''}">
<div id="root"><div ${docSheetAttrs}>${docLabel ? `<div class="doc-tag">${escapeHtml(docLabel)}</div>` : ''}${bodyHtml}</div></div>
<script>
(function() {
  var hlActive = ${highlightActive ? 'true' : 'false'};
  var spans = ${initialSpansJson};
  var anchor = ${initialAnchorJson};

  function post(msg) {
    if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
      window.ReactNativeWebView.postMessage(JSON.stringify(msg));
    }
  }

  function merge(list) {
    if (!list || !list.length) return [];
    var s = list.map(function(x) {
      return { start: Math.min(x.start, x.end), end: Math.max(x.start, x.end) };
    }).sort(function(a, b) { return (a.start - b.start) || (a.end - b.end); });
    var out = [s[0]];
    for (var i = 1; i < s.length; i++) {
      var cur = out[out.length - 1];
      if (s[i].start <= cur.end + 1) cur.end = Math.max(cur.end, s[i].end);
      else out.push({ start: s[i].start, end: s[i].end });
    }
    return out;
  }

  function isLit(idx) {
    for (var i = 0; i < spans.length; i++) {
      if (idx >= spans[i].start && idx <= spans[i].end) return true;
    }
    return false;
  }

  function removeAt(idx) {
    spans = spans.filter(function(s) { return idx < s.start || idx > s.end; });
  }

  function removeSingle(idx) {
    var next = [];
    for (var i = 0; i < spans.length; i++) {
      var s = spans[i];
      if (idx < s.start || idx > s.end) {
        next.push(s);
        continue;
      }
      if (s.start < idx) next.push({ start: s.start, end: idx - 1 });
      if (s.end > idx) next.push({ start: idx + 1, end: s.end });
    }
    spans = next;
  }

  function paint() {
    var nodes = document.querySelectorAll('#root .w');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var idx = Number(el.getAttribute('data-i'));
      var lit = isLit(idx);
      var isA = anchor === idx;
      if (isA) el.className = 'w hl anchor';
      else if (lit) el.className = 'w hl';
      else el.className = 'w';
    }
  }

  function emitHeight() {
    var h = document.getElementById('root').scrollHeight;
    if (h > 0) post({ type: 'height', height: Math.ceil(h) + 4 });
  }

  function handleDragSelection() {
    if (!hlActive) return false;
    var sel = window.getSelection ? window.getSelection() : null;
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return false;
    var range = sel.getRangeAt(0);
    var nodes = document.querySelectorAll('#root .w');
    var minI = null;
    var maxI = null;
    for (var i = 0; i < nodes.length; i++) {
      if (range.intersectsNode(nodes[i])) {
        var idx = Number(nodes[i].getAttribute('data-i'));
        if (minI === null || idx < minI) minI = idx;
        if (maxI === null || idx > maxI) maxI = idx;
      }
    }
    if (minI !== null && maxI !== null && maxI > minI) {
      spans = merge(spans.concat([{ start: minI, end: maxI }]));
      anchor = null;
      sel.removeAllRanges();
      paint();
      post({ type: 'highlightsChange', spans: spans, anchor: null });
      return true;
    }
    return false;
  }

  document.addEventListener('touchend', function() {
    setTimeout(handleDragSelection, 40);
  });

  document.getElementById('root').addEventListener('click', function(e) {
    var gapBtn = e.target && e.target.closest ? e.target.closest('.gap') : null;
    if (gapBtn) {
      post({ type: 'gapPress', number: Number(gapBtn.getAttribute('data-gap')) });
      return;
    }
    var wordEl = e.target && e.target.closest ? e.target.closest('.w') : null;
    if (!wordEl) return;
    var idx = Number(wordEl.getAttribute('data-i'));
    if (!hlActive) {
      if (isLit(idx)) {
        removeAt(idx);
        anchor = null;
        paint();
        post({ type: 'highlightsChange', spans: spans, anchor: null });
      }
      return;
    }
    if (anchor === null) {
      if (isLit(idx)) {
        removeAt(idx);
        anchor = null;
      } else {
        spans = merge(spans.concat([{ start: idx, end: idx }]));
        anchor = idx;
      }
    } else if (anchor === idx) {
      removeSingle(idx);
      anchor = null;
    } else {
      spans = merge(spans.concat([{ start: anchor, end: idx }]));
      anchor = null;
    }
    paint();
    post({ type: 'highlightsChange', spans: spans, anchor: anchor });
  });

  window.__setFontSize = function(px) {
    document.documentElement.style.setProperty('--fs', px + 'px');
    setTimeout(emitHeight, 30);
  };
  window.__setHighlightActive = function(flag) {
    hlActive = !!flag;
    if (!hlActive) anchor = null;
    document.body.className = hlActive ? 'hl-mode' : '';
    paint();
  };
  window.__setHighlights = function(nextSpans) {
    spans = merge(nextSpans || []);
    if (!spans.length) anchor = null;
    paint();
  };
  window.__setGaps = function(gapsMap) {
    var btns = document.querySelectorAll('#root .gap');
    for (var i = 0; i < btns.length; i++) {
      var btn = btns[i];
      var num = btn.getAttribute('data-gap');
      var cfg = gapsMap && gapsMap[num];
      btn.textContent = cfg && cfg.label ? cfg.label : '[' + num + ']';
      btn.className = cfg && cfg.tone ? 'gap tone-' + cfg.tone : 'gap';
    }
    setTimeout(emitHeight, 20);
  };

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(emitHeight).observe(document.getElementById('root'));
  }
  window.addEventListener('load', emitHeight);
  setTimeout(emitHeight, 50);
})();
</script>
</body>
</html>`;
}
