import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError } from '@/api/errors';
import { pronunciationChoices, pronunciationErrorKey } from '../pronunciation-presentation';
import { parseSourceMetadata, sourceLabelKey } from '../source-metadata';
import { entry, entryId } from './fixtures';
import type { LexiconPronunciationVariant } from '../types';

function variant(id: string, region: string[], notation: string | null, protectedAudio = true): LexiconPronunciationVariant {
  return { id, form: 'go', notation, notationSystem: 'IPA', usage: null, scopeStatus: 'UNSPECIFIED', partOfSpeech: null, regions: region,
    recordings: [{ id, itemId: null, accent: region.join('/'), ipa: notation, audioFile: `${id}.ogg`, audioUrl: null, sourceUrl: null, tags: [], assetId: null,
      audioEndpoint: protectedAudio ? `/api/v1/lexicon/${entryId}/pronunciations/${id}/audio` : null, pronunciationContext: {}, regions: region }] };
}
test('one-tap choices use exact recording regions and their own IPA without fabricating AU or losing extra records', () => {
  const value = entry({ pronunciationVariants: [variant('us-no-ipa', ['US'], null), variant('uk', ['UK'], '/ɡəʊ/'), variant('us', ['US'], '/ɡoʊ/'), variant('unknown', [], null), variant('au-blocked', ['AU'], '/ɡəʉ/', false)] });
  const result = pronunciationChoices(value);
  assert.deepEqual(result.quick.map(v => [v.region, v.recording.id, v.variant.notation]), [['UK', 'uk', '/ɡəʊ/'], ['US', 'us', '/ɡoʊ/']]);
  assert.deepEqual(result.additional.map(v => v.recording.id), ['us-no-ipa', 'unknown', 'au-blocked']);
  assert.equal(value.pronunciationVariants.length, 5);
});
test('source metadata is readable fields and malformed or missing metadata never crashes', () => {
  assert.equal(sourceLabelKey('viwiktionary'), 'lexicon.sourceVi');
  assert.equal(sourceLabelKey('unknown-provider'), null);
  const value = parseSourceMetadata('{"upstream_dump_date":"2026-09-02","files":[{"path":"source.gz","size_bytes":23}],"extra":null}');
  assert.deepEqual(value.fields[0], { path: ['upstream_dump_date'], value: '2026-09-02' });
  assert.deepEqual(value.fields[1], { path: ['files', '1', 'path'], value: 'source.gz' });
  assert.equal(parseSourceMetadata(null).invalid, false);
  for (const raw of ['{bad', 'null', '[]', '42']) assert.equal(parseSourceMetadata(raw).invalid, true);
});
test('audio error copy separates missing, network, rate-limit, busy, configuration and system failures', () => {
  for (const [options, key] of [
    [{ kind: 'notFound', status: 404 }, 'audioMissing'], [{ kind: 'network' }, 'audioNetwork'],
    [{ kind: 'server', status: 503, code: 'AUDIO_SOURCE_BUSY' }, 'audioLimited'],
    [{ kind: 'server', status: 503, code: 'AUDIO_PREPARATION_BUSY' }, 'audioBusy'],
    [{ kind: 'server', status: 503, code: 'AUDIO_CACHE_NOT_CONFIGURED' }, 'audioConfiguration'],
    [{ kind: 'server', status: 503, code: 'AUDIO_STORAGE_UNAVAILABLE' }, 'audioSystem'],
  ] as const) assert.equal(pronunciationErrorKey(new ApiError(options)), `lexicon.${key}`);
});
