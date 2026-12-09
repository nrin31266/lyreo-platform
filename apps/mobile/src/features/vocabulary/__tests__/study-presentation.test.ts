import assert from 'node:assert/strict';
import test from 'node:test';
import { entrySaveInput, packTitle, primaryMeaning, protectedEntryMedia, protectedPackCover, publicAttributionUrl, unitLevelBadge } from '../study-presentation';
import { buildVocabularyEntryRoute, buildVocabularyFlashcardRoute, parseVocabularyId } from '@/navigation/routes';
import { entry, entryId, pack, unitId } from './study-fixtures';

test('regional/example media require matching entry and asset identity, not an arbitrary bearer URL', () => {
  const value = entry();
  assert.equal(protectedEntryMedia(value, 'ukAudio'), value.ukAudioUrl);
  assert.equal(protectedEntryMedia(value, 'secondExampleAudio'), null);
  assert.equal(protectedEntryMedia(entry({ ukAudioUrl: 'https://outside.test/audio' }), 'ukAudio'), null);
  assert.equal(protectedEntryMedia(entry({ ukAudioUrl: value.usAudioUrl }), 'ukAudio'), null);
  assert.equal(protectedPackCover({ ...pack, coverUrl: 'https://outside.test/image' }), null);
  assert.equal(publicAttributionUrl('https://user:secret@github.com/source'), null);
});
test('saving an entry sense preserves the curated identity/revision without a guessed lexicon identity', () => {
  const input = entrySaveInput(entry(), unitId, 0);
  assert.equal(input.sourceEntryId, entryId); assert.equal(input.senseIndex, 0); assert.equal(input.sourceRevision, 7);
  assert.equal(input.meaningVi, 'quả táo'); assert.equal(input.contextSentence, 'An apple a day.');
  assert.equal(input.headwordId, undefined); assert.equal(input.lexiconSenseId, undefined);
});
test('localization uses real fallback content and navigation validates IDs without changing their identity', () => {
  assert.equal(packTitle({ titleVi: '', titleEn: 'Words' }, 'vi'), 'Words');
  assert.equal(primaryMeaning({ pos: 'n', meaningVi: null, definitionEn: 'fruit' }, 'vi'), 'fruit');
  assert.equal(parseVocabularyId([entryId, unitId]), null);
  assert.equal(parseVocabularyId('../invalid'), null);
  assert.deepEqual(buildVocabularyEntryRoute(unitId, entryId).params, { unitId, entryId });
  assert.equal(buildVocabularyFlashcardRoute({ unitId, scope: 'ALL', limit: 200 }).params.limit, '200');
});

test('only adds a separate CEFR badge when the lesson title does not already show it', () => {
  assert.equal(unitLevelBadge({ title: 'A1 · 01', level: 'A1' }), undefined);
  assert.equal(unitLevelBadge({ title: 'Giới thiệu bản thân', level: 'A1' }), 'A1');
});
