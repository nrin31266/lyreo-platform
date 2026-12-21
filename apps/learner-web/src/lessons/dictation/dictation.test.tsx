import { describe, expect, it } from 'vitest';
import { toggleWordPoolWord } from './index';

describe('toggleWordPoolWord', () => {
  it('adds a pool word to an empty answer', () => {
    expect(toggleWordPoolWord('', 'Meet')).toBe('Meet');
  });

  it('removes the first matching occurrence when a pool word is selected', () => {
    expect(toggleWordPoolWord('Meet me by the bank.', 'me')).toBe('Meet by the bank.');
    expect(toggleWordPoolWord('Meet me me today', 'me')).toBe('Meet me today');
  });

  it('appends a word that is not present and normalizes surrounding whitespace', () => {
    expect(toggleWordPoolWord('  Meet   me  ', 'today')).toBe('Meet me today');
  });
});
