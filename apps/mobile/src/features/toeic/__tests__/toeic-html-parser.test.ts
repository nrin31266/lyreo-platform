import assert from 'node:assert/strict';
import test from 'node:test';
import { layoutPassageTable, parseToeicPassage, type PassageNode } from '../toeic-html-parser';

function flatten(nodes: PassageNode[]): PassageNode[] {
  return nodes.flatMap((node) => node.kind === 'element' ? [node, ...flatten(node.children)] : [node]);
}

test('preserves sanitizer elements and decodes entities without executing markup', () => {
  const html = '<div><p style="text-align: center">Hi&nbsp;&mdash;&amp;<span><strong>strong</strong><b>b</b><em>em</em><i>i</i><u>u</u><small>s</small><sup>2</sup><sub>3</sub><br></span></p><pre>one\n  two</pre><hr><h1>A</h1><h2>B</h2><h3>C</h3><h4>D</h4><blockquote>quote</blockquote><ol><li>number</li></ol><ul><li>bullet</li></ul><script>alert(1)</script><img src="external"><p>unclosed';
  const nodes = flatten(parseToeicPassage(html));
  const tags = nodes.flatMap((node) => node.kind === 'element' ? [node.tag] : []);
  for (const tag of ['div','p','span','strong','b','em','i','u','small','sup','sub','br','pre','hr','h1','h2','h3','h4','blockquote','ol','ul','li']) {
    assert.ok(tags.includes(tag), tag);
  }
  assert.ok(nodes.some((node) => node.kind === 'text' && node.text === 'Hi\u00a0—&'));
  assert.ok(nodes.some((node) => node.kind === 'element' && node.tag === 'p' && node.align === 'center'));
  assert.ok(nodes.some((node) => node.kind === 'text' && node.text === 'unclosed'));
  assert.ok(!nodes.some((node) => node.kind === 'text' && node.text.includes('alert')));
});

test('lays out colgroups, row spans and column spans without overlapping cells', () => {
  const table = parseToeicPassage('<table><colgroup><col span="3"></colgroup><thead><tr><th colspan="3">A</th></tr></thead><tbody><tr><td rowspan="2">B</td><td>C</td><td>D</td></tr><tr><td colspan="2">E</td></tr></tbody><tfoot><tr><td colspan="3">F</td></tr></tfoot></table>')[0];
  assert.ok(table?.kind === 'element');
  const grid = layoutPassageTable(table);
  assert.equal(grid.columns, 3);
  assert.equal(grid.rows, 4);
  assert.deepEqual(grid.cells.map(({ row, column, rowSpan, colSpan }) => [row, column, rowSpan, colSpan]),
    [[0, 0, 1, 3], [1, 0, 2, 1], [1, 1, 1, 1], [1, 2, 1, 1], [2, 1, 1, 2], [3, 0, 1, 3]]);
});

test('extracts numbered and anonymous Part 6 gaps and marks Part 7 insertions', () => {
  const gaps = flatten(parseToeicPassage('<p>(131) <b>[132]</b> ___133___ ____</p>', { gaps: [131, 132, 133, 134] }));
  assert.deepEqual(gaps.flatMap((node) => node.kind === 'gap' ? [node.number] : []), [131, 132, 133, 134]);
  const markers = flatten(parseToeicPassage('<p>[1] [2] [3] [4] [5]</p>', { markInsertions: true }));
  assert.deepEqual(markers.flatMap((node) => node.kind === 'marker' ? [node.number] : []), [1, 2, 3, 4]);
});
