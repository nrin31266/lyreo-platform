import type { LexiconEntry, LexiconSearchHit, LexiconSense } from '../types';

export const entryId = '11111111-1111-1111-1111-111111111111';
export const headwordId = '22222222-2222-2222-2222-222222222222';
export const viSense: LexiconSense = {
  id: '33333333-3333-3333-3333-333333333333', itemId: 'item-vi', position: 1,
  partOfSpeech: 'verb', definitionEn: null, translationVi: 'di chuyển', translationStatus: 'AVAILABLE',
  rawGlosses: ['di chuyển'], examples: [{ text: 'I go home.', translation: 'Tôi về nhà.', extra: { retained: true } }],
  tags: [], matchedQualifier: null, definitions: { vi: 'di chuyển' }, sourceContext: { source: 'viwiktionary' },
};
export const enSense: LexiconSense = {
  ...viSense, id: '44444444-4444-4444-4444-444444444444', itemId: 'item-en',
  definitionEn: 'To move.', translationVi: null, translationStatus: 'MISSING',
  rawGlosses: ['To move.'], examples: [{ text: 'We go now.', translation: null }],
  definitions: { en: 'To move.' }, sourceContext: { source: 'enwiktionary' },
};
export function entry(overrides: Partial<LexiconEntry> = {}): LexiconEntry {
  return {
    id: entryId, headwordId, canonicalForm: 'go', normalizedForm: 'go', type: 'WORD', language: 'en',
    readingModes: ['en-vi', 'en-en'], sourceMetadataJson: null, licenseText: 'Test source license',
    items: [
      { id: 'item-vi', partOfSpeech: 'verb', posTitle: 'verb', etymologyNumber: null, etymologyText: null, orderIndex: 0 },
      { id: 'item-en', partOfSpeech: 'verb', posTitle: 'verb', etymologyNumber: null, etymologyText: 'Source origin.', orderIndex: 1 },
    ],
    forms: [{ id: 'form-1', itemId: 'item-en', form: 'went', normalizedForm: 'went', tags: ['past'] }],
    senses: [viSense, enSense], pronunciations: [], pronunciationVariants: [],
    translations: [{ id: 'candidate', itemId: null, senseId: null, wordVi: 'UNVERIFIED CANDIDATE', source: 'source', sourceScope: 'entry', sourceSenseQualifier: null, linkStatus: 'ENTRY_CANDIDATE', unlinkedReason: null, tags: [], sourcePos: null }],
    ...overrides,
  };
}
export function hit(overrides: Partial<LexiconSearchHit> = {}): LexiconSearchHit {
  return { entryId, headword: 'go', entryType: 'WORD', partsOfSpeech: ['verb'], matchType: 'EXACT_FORM', matchedText: 'went', ...overrides };
}
