import { parseDocument } from 'htmlparser2';

const ALLOWED = new Set([
  'div', 'p', 'pre', 'span', 'strong', 'b', 'em', 'i', 'u', 'br', 'hr', 'h1', 'h2', 'h3', 'h4',
  'small', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'colgroup', 'col',
  'sup', 'sub', 'blockquote',
]);
const DOC_CLASSES = new Set([
  'email', 'letter', 'memo', 'notice', 'article', 'report', 'webpage',
  'textmsg', 'chat', 'jobad', 'advertisement', 'brochure', 'form', 'schedule',
]);

export type PassageNode =
  | { kind: 'text'; text: string }
  | { kind: 'gap' | 'marker'; number: number }
  | { kind: 'element'; tag: string; children: PassageNode[]; align?: 'left' | 'right' | 'center' | 'justify';
    pre?: boolean; docClass?: string; boxed?: boolean; colspan: number; rowspan: number };

type Element = Extract<PassageNode, { kind: 'element' }>;
type Source = ReturnType<typeof parseDocument>['children'][number];

function span(raw?: string) {
  return raw && /^[1-9]\d?$/.test(raw) ? Math.min(24, Number(raw)) : 1;
}

export function parseToeicPassage(html: string, { gaps = [], markInsertions = false }: { gaps?: number[]; markInsertions?: boolean } = {}): PassageNode[] {
  const usedGaps = new Set<number>();
  function textNodes(text: string): PassageNode[] {
    const nodes: PassageNode[] = [];
    let offset = 0;
    for (const match of text.matchAll(/\((\d+)\)|\[(\d+)\]|_{2,}(\d+)_{2,}|_{3,}/g)) {
      const number = Number(match[1] ?? match[2] ?? match[3]);
      const gap = gaps.includes(number) ? number
        : Number.isNaN(number) ? gaps.find((candidate) => !usedGaps.has(candidate)) : undefined;
      const marker = markInsertions && match[2] && number >= 1 && number <= 4 ? number : undefined;
      if (gap === undefined && marker === undefined) continue;
      if (match.index > offset) nodes.push({ kind: 'text', text: text.slice(offset, match.index) });
      if (gap !== undefined) {
        usedGaps.add(gap);
        nodes.push({ kind: 'gap', number: gap });
      } else if (marker !== undefined) {
        nodes.push({ kind: 'marker', number: marker });
      }
      offset = match.index + match[0].length;
    }
    if (offset < text.length) nodes.push({ kind: 'text', text: text.slice(offset) });
    return nodes;
  }

  function convert(node: Source): PassageNode[] {
    if (node.type === 'text') return textNodes(node.data);
    if (node.type !== 'tag') return [];
    if (!ALLOWED.has(node.name)) return node.children.flatMap(convert);
    const style = node.attribs.style ?? '';
    const align = /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:;|$)/i.exec(style)?.[1]?.toLowerCase() as Element['align'];
    const docClass = (node.attribs.class ?? '').toLowerCase().split(/\s+/).find((name) => DOC_CLASSES.has(name));
    const boxed = /\bborder\s*:/i.test(style);
    return [{
      kind: 'element',
      tag: node.name,
      children: node.children.flatMap(convert),
      align,
      pre: node.name === 'pre' || /(?:^|;)\s*white-space\s*:\s*pre-wrap\s*(?:;|$)/i.test(style),
      ...(docClass ? { docClass } : {}),
      ...(boxed ? { boxed } : {}),
      colspan: span(node.attribs.colspan ?? node.attribs.span),
      rowspan: span(node.attribs.rowspan),
    }];
  }
  return parseDocument(html, { decodeEntities: true }).children.flatMap(convert);
}

export type PassageCell = { node: Element; row: number; column: number; rowSpan: number; colSpan: number };

export function layoutPassageTable(table: Element) {
  const rows = table.children.flatMap((node) => {
    if (node.kind !== 'element') return [];
    if (node.tag === 'tr') return [node];
    return ['thead', 'tbody', 'tfoot'].includes(node.tag)
      ? node.children.filter((child): child is Element => child.kind === 'element' && child.tag === 'tr') : [];
  });
  let columns = table.children.reduce((count, node) => {
    if (node.kind !== 'element') return count;
    if (node.tag === 'col') return count + node.colspan;
    if (node.tag !== 'colgroup') return count;
    return count + (node.children.reduce((sum, col) => sum + (col.kind === 'element' && col.tag === 'col' ? col.colspan : 0), 0) || node.colspan);
  }, 0);
  const occupied = rows.map(() => new Set<number>());
  const cells: PassageCell[] = [];
  rows.forEach((row, rowIndex) => {
    let column = 0;
    for (const node of row.children) {
      if (node.kind !== 'element' || (node.tag !== 'td' && node.tag !== 'th')) continue;
      const colSpan = node.colspan;
      const rowSpan = Math.min(rows.length - rowIndex, node.rowspan);
      while (Array.from({ length: colSpan }, (_, index) => column + index).some((index) => occupied[rowIndex]?.has(index))) column++;
      cells.push({ node, row: rowIndex, column, rowSpan, colSpan });
      for (let r = rowIndex; r < rowIndex + rowSpan; r++) {
        for (let c = column; c < column + colSpan; c++) occupied[r]?.add(c);
      }
      column += colSpan;
      columns = Math.max(columns, column);
    }
  });
  return { cells, rows: rows.length, columns };
}
