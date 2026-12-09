import assert from 'node:assert/strict';
import test from 'node:test';
import { getSemanticTheme } from '../../../theme';
import { buildToeicPassageHtmlDocument, type PassageThemeTokens } from '../toeic-passage-html';

const THEME: PassageThemeTokens = getSemanticTheme('light');

test('builds responsive HTML with sequential word indices, gap buttons, tables, and marks', () => {
  const doc = buildToeicPassageHtmlDocument({
    html: '<p>Dear Resident (131)</p><table><tr><th>Header</th></tr><tr><td>Parking lot</td></tr></table>',
    part: 6,
    fontSize: 16,
    gaps: { 131: { label: '[131 · A]', tone: 'selected' } },
    highlights: [{ start: 1, end: 2 }],
    highlightActive: true,
    theme: THEME,
  });

  assert.match(doc, /<span class="w" data-i="0">Dear<\/span>/);
  assert.match(doc, /<span class="w hl" data-i="1">Resident<\/span>/);
  assert.match(doc, /<button type="button" class="gap tone-selected" data-gap="131">\[131 · A\]<\/button>/);
  assert.match(doc, /<div class="tbl-wrap"><table>/);
  assert.match(doc, /class="hl-mode"/);
  assert.match(doc, /window\.__setFontSize/);
});

test('escapes unsafe text inside passage HTML without raw script execution', () => {
  const doc = buildToeicPassageHtmlDocument({
    html: '<p><script>alert(1)</script>Safe text</p>',
    part: 7,
    fontSize: 14,
    theme: THEME,
  });

  assert.doesNotMatch(doc, /alert\(1\)/);
  assert.match(doc, /<span class="w" data-i="0">Safe<\/span>/);
});
