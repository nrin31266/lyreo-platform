import assert from 'node:assert/strict';
import test from 'node:test';
import { formatStudyText } from '../format-study-text';

test('replaces inline LaTeX math symbols with readable Unicode while keeping currency', () => {
  assert.equal(
    formatStudyText('Paraphrase: parking space $\\approx$ assigns spots ($50 fee).'),
    'Paraphrase: parking space ≈ assigns spots ($50 fee).',
  );
  assert.equal(
    formatStudyText('A $\\rightarrow$ B and C \\neq D, x \\leq 10'),
    'A → B and C ≠ D, x ≤ 10',
  );
  assert.equal(formatStudyText(null), '');
});
