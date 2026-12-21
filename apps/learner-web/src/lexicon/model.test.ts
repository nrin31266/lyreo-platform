import { afterEach, describe, expect, it } from 'vitest';
import { definition, entryUrl, reading, recentQueries, selectedText, targetFrom, type Lookup } from './model';
import type { LexiconEntry, LexiconSense } from './types';

const entryId = 'a0000000-1234-4100-9100-123456789012';
const headwordId = 'b0000000-1234-4100-9100-123456789012';
const senseId = 'c0000000-1234-4100-9100-123456789012';

describe('dictionary routes', () => {
  it('round trips an exact sense or a headword, excluding the selection and private context', () => {
    const target: Lookup = {
      entryId, senseId, mode: 'en-vi', term: 'bank',
      context: { sentence: 'Meet me at the bank.', translationVi: 'Hẹn ở ngân hàng.' },
    };
    const url = new URL(entryUrl(target), 'https://example.org');
    expect(url.pathname).toBe('/dictionary');
    expect(Object.fromEntries(url.searchParams)).toEqual({ entryId, senseId, mode: 'en-vi' });
    expect(targetFrom(url.searchParams)).toEqual({ entryId, senseId, mode: 'en-vi' });
    const headword = { headwordId, senseId, mode: 'en-en' } as const;
    expect(targetFrom(new URL(entryUrl(headword), url).searchParams)).toEqual(headword);
    expect(entryUrl({})).toBe('/dictionary');
    expect(targetFrom(new URLSearchParams())).toEqual({});
  });

  it.each([
    'mode=bad', 'mode=en-en&mode=en-vi', 'entryId=', 'entryId=not-a-uuid', 'headwordId=../entry', `senseId=${senseId}`,
    `headwordId=${headwordId}&entryId=${entryId}`,
    `entryId=${entryId}&entryId=${entryId}`,
    `headwordId=${headwordId}&headwordId=${entryId}`,
    `entryId=${entryId}&senseId=${senseId}&senseId=${headwordId}`,
    `entryId=${entryId}&senseId=bad`,
  ])('rejects an invalid or ambiguous identity in %s', query => {
    expect(targetFrom(new URLSearchParams(query))).toBeNull();
  });
});

describe('recent queries', () => {
  it('trims, moves a repeated term to the front, keeps eight and leaves the old list untouched', () => {
    const previous = ['a', 'b', 'c', 'Bank', 'd', 'e', 'f', 'g'];
    const revised = recentQueries(previous, '  bank  ');
    expect(revised).toEqual(['bank', 'a', 'b', 'c', 'd', 'e', 'f', 'g']);
    expect(previous[3]).toBe('Bank');
    expect(recentQueries(revised, 'break the ice')).toEqual(['break the ice', ...revised.slice(0, 7)]);
  });

  it('accepts the length limit after trimming and ignores whitespace and longer input', () => {
    const limit = 'a'.repeat(120);
    expect(recentQueries([], ' ' + limit + ' ')).toEqual([limit]);
    expect(recentQueries(['bank'], limit + 'x')).toEqual(['bank']);
    expect(recentQueries(['bank'], '  \n ')).toEqual(['bank']);
  });
});

describe('reading preference', () => {
  const english: LexiconSense = {
    id: senseId, position: 1, itemId: 'noun', partOfSpeech: 'noun', translationVi: ' ',
    definitionEn: '  The edge of a river.  ', definitions: {}, examples: [], matchedQualifier: null,
    rawGlosses: [], sourceContext: {}, tags: [], translationStatus: 'UNVERIFIED',
  };
  const vietnamese = { ...english, id: 'vi', translationVi: ' ngân hàng ', definitionEn: null };
  const entry: LexiconEntry = {
    id: entryId, headwordId, canonicalForm: 'bank', normalizedForm: 'bank', type: 'WORD', language: 'en',
    readingModes: ['en-vi', 'en-en'], sourceMetadataJson: null, licenseText: null, items: [], forms: [],
    senses: [english, vietnamese], pronunciations: [], pronunciationVariants: [], translations: [],
  };

  it('uses locale by default and allows a supported explicit preference', () => {
    expect(reading(entry, {}, 'vi-VN').initial).toBe('en-vi');
    expect(reading(entry, {}, 'en-US').initial).toBe('en-en');
    expect(reading(entry, { mode: 'en-vi' }, 'en').initial).toBe('en-vi');
  });

  it('opens the requested sense in its own language while keeping other valid modes available', () => {
    expect(reading(entry, { senseId, mode: 'en-vi' }, 'vi')).toEqual({
      initial: 'en-en', modes: ['en-vi', 'en-en'],
    });
    expect(reading(entry, { senseId: 'vi' }, 'en').initial).toBe('en-vi');
    expect(definition(english, 'en-en')).toBe('The edge of a river.');
    expect(definition(vietnamese, 'en-vi')).toBe('ngân hàng');
  });

  it('offers no fabricated translation or definition when a side is missing', () => {
    expect(reading({ ...entry, senses: [english] }, {}, 'vi')).toEqual({ initial: 'en-en', modes: ['en-en'] });
    expect(reading({ ...entry, senses: [vietnamese] }, {}, 'en')).toEqual({ initial: 'en-vi', modes: ['en-vi'] });
    expect(reading({ ...entry, senses: [] }, {}, 'vi').modes).toEqual([]);
  });
});

describe('lookup selections', () => {
  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    document.body.replaceChildren();
  });

  function select(markup: string, selector: string) {
    document.body.innerHTML = markup;
    const root = document.querySelector(selector)!;
    const range = document.createRange();
    range.selectNodeContents(root);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    return selection;
  }

  it('keeps sentence context and translation from the released anchor for a nested selection', () => {
    const selection = select('<p data-lookup="sentence" data-translation="Bên bờ sông">The <em>river bank</em>.</p>', 'em');
    expect(selectedText(selection)).toEqual({
      term: 'river bank', anchor: document.querySelector('p'),
      context: { sentence: 'The river bank.', translationVi: 'Bên bờ sông' },
    });
  });

  it('never invents sentence context for a definition or submits an empty selection', () => {
    const selection = select('<span data-lookup="definition">bank</span>', 'span');
    expect(selectedText(selection)?.context).toBeUndefined();
    selection.collapseToStart();
    expect(selectedText(selection)).toBeNull();
    expect(selectedText(null)).toBeNull();
  });

  it('rejects selections spanning multiple separately released sentences and plain text outside them', () => {
    const selection = select('<div><p data-lookup="sentence">One</p><p data-lookup="sentence">Two</p></div>', 'div');
    expect(selectedText(selection)).toBeNull();
    expect(selectedText(select('<p>Private sentence</p>', 'p'))).toBeNull();
  });

  it.each(['hidden', 'inert', 'aria-hidden="true"', 'contenteditable="true"', 'role="dialog"'])(
    'blocks a released region inside a %s container', attribute => {
      const selection = select(`<div ${attribute}><span data-lookup="sentence">bank</span></div>`, 'span');
      expect(selectedText(selection)).toBeNull();
    },
  );

  it.each(['<span contenteditable>private</span>', '<span role="textbox">private</span>', '<input>', '<textarea>secret</textarea>', '<select></select>', '<span hidden>secret</span>'])(
    'does not forward context containing a protected descendant %s', child => {
      const selection = select(`<p data-lookup="sentence"><b>bank</b>${child}</p>`, 'b');
      expect(selectedText(selection)).toBeNull();
    },
  );

  it.each(['', '   ', '1234?!', 'a'.repeat(121)])('rejects unsuitable query text %s', term => {
    expect(selectedText(select(`<span data-lookup="definition">${term}</span>`, 'span'))).toBeNull();
  });
});
