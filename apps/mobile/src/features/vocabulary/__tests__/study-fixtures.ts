import { PRACTICE_MODES, type StudyEntry, type StudyPack, type StudyUnitDetail } from '../study-types';
export const packId = '10000000-0000-4000-8000-000000000001';
export const unitId = '20000000-0000-4000-8000-000000000002';
export const entryId = '30000000-0000-4000-8000-000000000003';
export const availability = Object.fromEntries(PRACTICE_MODES.map(mode => [mode, mode === 'LISTEN_WRITE' ? 0 : 2])) as StudyUnitDetail['modeAvailability'];
export const pack: StudyPack = { id: packId, titleEn: 'Daily life', titleVi: 'Đời sống', unitCount: 1, entryCount: 2, completedEntries: 1, accessMode: 'PUBLIC', requiredFeatureKey: null, locked: false, lockReason: null, coverImageId: 'cover', coverUrl: `/api/v1/vocabulary/packs/${packId}/cover` };
export function entry(overrides: Partial<StudyEntry> = {}): StudyEntry {
  const assets = { image: 'image', ukAudio: 'uk', usAudio: 'us', exampleAudio: 'example', secondExampleAudio: null };
  return { id: entryId, position: 1, term: 'apple', revision: 7, progressStatus: 'NOT_STARTED',
    content: { ipaUk: '/ˈæpəl/', ipaUs: '/ˈæpəl/', senses: [{ pos: 'n', definitionEn: 'a fruit', meaningVi: 'quả táo' }], examples: ['An apple a day.', 'She ate an apple.'], examplesVi: ['Mỗi ngày một quả táo.', 'Cô ấy ăn một quả táo.'], collocations: ['apple tree'], collocationsVi: ['cây táo'], family: [], synonyms: [], antonyms: [], needsReview: false, contextNotes: [] },
    imageId: assets.image, ukAudioId: assets.ukAudio, usAudioId: assets.usAudio, exampleAudioId: assets.exampleAudio, secondExampleAudioId: null,
    imageUrl: `/api/v1/vocabulary/entries/${entryId}/media/image`, ukAudioUrl: `/api/v1/vocabulary/entries/${entryId}/media/uk`, usAudioUrl: `/api/v1/vocabulary/entries/${entryId}/media/us`, exampleAudioUrl: `/api/v1/vocabulary/entries/${entryId}/media/example`, secondExampleAudioUrl: null, ...overrides };
}
export function unit(): StudyUnitDetail { return { id: unitId, packId, position: 1, level: 'A1', title: 'A1 · 01', entryCount: 1, completedEntries: 0, revision: 0, modeAvailability: availability, entries: [entry()], attribution: null, accessMode: 'PUBLIC', requiredFeatureKey: null }; }
