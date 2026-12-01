import assert from 'node:assert/strict';
import test from 'node:test';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { buildLexiconEntryRoute, buildLexiconSearchRoute } from '@/navigation/routes';
import { getLexiconEntry, isValidLexiconQuery, searchLexicon } from '../api';
import { availableReadingModes, firstRouteParam, lexiconErrorKey, parseLexiconTarget, preferredReadingMode, protectedPronunciationEndpoint, readableExamples, senseGroups } from '../presentation';
import { buildLexiconSaveInput } from '../save-input';
import { enSense, entry, entryId, headwordId, hit, viSense } from './fixtures';

test('search preserves case, encoding and backend ranking without detail requests', async () => {
  const response = { results: [hit({ headword: 'Went' }), hit()], hasMore: true, licenseText: 'source', sourceMetadataJson: null };
  const calls: string[] = [];
  const controller = new AbortController();
  const client: ApiClient = { request: async <T>(path: string, init?: RequestInit) => {
    calls.push(path); assert.equal(init?.signal, controller.signal); return response as T;
  } };
  assert.equal(await searchLexicon(client, ' Went & go ', controller.signal), response);
  assert.deepEqual(calls, ['/api/v1/lexicon/search?q=Went%20%26%20go&limit=20']);
  assert.equal(isValidLexiconQuery(' '), false);
  assert.equal(isValidLexiconQuery('a'), true);
  assert.equal(isValidLexiconQuery('a'.repeat(120)), true);
  assert.equal(isValidLexiconQuery('a'.repeat(121)), false);
});

test('route helpers preserve separate identities and reject ambiguous or malformed incoming links', async () => {
  assert.equal(buildLexiconSearchRoute('Went').params.q, 'Went');
  assert.deepEqual(buildLexiconEntryRoute({ headwordId }, { surface: 'went', senseId: viSense.id }).params, { headwordId, surface: 'went', senseId: viSense.id });
  assert.deepEqual(parseLexiconTarget({ entryId }), { entryId });
  assert.deepEqual(parseLexiconTarget({ headwordId: [headwordId] }), { headwordId });
  assert.equal(parseLexiconTarget({ entryId, headwordId }), null);
  assert.equal(parseLexiconTarget({ entryId: ['bad', entryId] }), null);
  assert.equal(parseLexiconTarget({ entryId: 'bad' }), null);
  assert.equal(parseLexiconTarget({}), null);
  assert.equal(firstRouteParam(['a', 'b']), undefined);
  const calls: string[] = [];
  const client: ApiClient = { request: async <T>(path: string) => { calls.push(path); return entry() as T; } };
  await getLexiconEntry(client, { entryId });
  await getLexiconEntry(client, { headwordId });
  assert.deepEqual(calls, [`/api/v1/lexicon/${entryId}`, `/api/v1/lexicon/by-headword/${headwordId}`]);
});

test('reading modes keep original sense and item identities without pairing translation candidates', () => {
  const value = entry();
  assert.equal(preferredReadingMode(value, 'vi-VN'), 'en-vi');
  assert.equal(preferredReadingMode(value, 'en-US'), 'en-en');
  assert.equal(preferredReadingMode(value, 'vi-VN', enSense.id), 'en-en');
  assert.equal(preferredReadingMode(value, 'en-US', viSense.id), 'en-vi');
  assert.deepEqual(senseGroups(value, 'en-vi').map(group => group.senses.map(s => s.id)), [[viSense.id]]);
  assert.deepEqual(senseGroups(value, 'en-en').map(group => group.senses.map(s => s.id)), [[enSense.id]]);
  const englishOnly = entry({ readingModes: ['en-en'], senses: [enSense] });
  assert.equal(preferredReadingMode(englishOnly, 'vi'), 'en-en');
  assert.deepEqual(availableReadingModes(englishOnly), ['en-en']);
  assert.deepEqual(senseGroups(englishOnly, 'en-vi'), []);
  assert.deepEqual(readableExamples({ ...viSense, examples: [{ text: null }, { text: { nested: true } }, { text: 'A source example.', translation: { nested: true } }] }), [{ text: 'A source example.', translation: null }]);
});

test('saving snapshots only the selected sense, keeps dedup identity, and never guesses audio or translations', () => {
  const { input, tooLong } = buildLexiconSaveInput(entry(), viSense);
  assert.equal(tooLong, false);
  assert.deepEqual(input, { headwordId, lexiconSenseId: viSense.id, term: 'go', partOfSpeech: 'verb', meaningVi: 'di chuyển', contextSentence: 'I go home.', contextTranslationVi: 'Tôi về nhà.', sourceContextType: 'LEXICON', sourceContextId: entryId });
  const english = buildLexiconSaveInput(entry(), enSense).input;
  assert.equal(english.meaningVi, undefined);
  assert.equal(english.definitionEn, 'To move.');
  assert.equal(english.sourceEntryId, undefined);
  assert.equal(english.senseIndex, undefined);
  assert.equal(english.audioAssetId, undefined);
  assert.equal(english.ipa, undefined);
  const long = buildLexiconSaveInput(entry(), { ...viSense, translationVi: 'x'.repeat(1001) });
  assert.equal(long.tooLong, true);
  assert.equal(long.input.meaningVi?.length, 1001);
});

test('protected audio routing rejects external, protocol-relative and unrelated recording endpoints', () => {
  const id = '55555555-5555-5555-5555-555555555555';
  const path = `/api/v1/lexicon/${entryId}/pronunciations/${id}/audio`;
  assert.equal(protectedPronunciationEndpoint(entryId, { id, audioEndpoint: path }), path);
  for (const audioEndpoint of [null, 'https://example.org/audio.mp3', '//example.org/audio.mp3', path + '?redirect=external', '/api/v1/lessons/other/audio']) {
    assert.equal(protectedPronunciationEndpoint(entryId, { id, audioEndpoint }), null);
  }
});

test('errors expose localized recovery keys instead of internal backend detail', () => {
  assert.equal(lexiconErrorKey(new ApiError({ kind: 'timeout' })), 'lexicon.errors.network');
  assert.equal(lexiconErrorKey(new ApiError({ kind: 'rateLimited', retryAfterSeconds: 12 })), 'lexicon.errors.rateLimited');
  assert.equal(lexiconErrorKey(new ApiError({ kind: 'notFound' })), 'lexicon.errors.notFound');
  assert.equal(lexiconErrorKey(new Error('internal'), true), 'lexicon.errors.save');
});

test('attribution preserves metadata while opening only official public pages over HTTPS', async () => {
  const { recordingAttributionLink } = await import('../presentation');
  assert.equal(recordingAttributionLink('http://creativecommons.org/licenses/by-sa/3.0/'), 'https://creativecommons.org/licenses/by-sa/3.0/');
  assert.equal(recordingAttributionLink('https://commons.wikimedia.org/wiki/File:Book.ogg'), 'https://commons.wikimedia.org/wiki/File:Book.ogg');
  for (const unsafe of ['javascript:alert(1)', 'https://127.0.0.1/license', 'https://creativecommons.org@evil.example/license', 'https://creativecommons.org:8443/license']) {
    assert.equal(recordingAttributionLink(unsafe), null);
  }
});
