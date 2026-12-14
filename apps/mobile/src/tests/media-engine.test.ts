import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { registerPurgeHandler, runRegisteredPurgeHandlers } from '../api/purge-registry';
import { sharedRateLimitTracker } from '../api/rate-limit';
import { sessionEvents } from '../auth/session-events';
import {
  type AudioCacheDriver,
  AudioCacheError,
  type AudioDownloadResponse,
  buildAudioCacheKeyInput,
  createAudioCache,
  isLocalFileUri,
  SHADOWING_AUDIO_CACHE_TTL_MS,
} from '../media/audio-cache';
import {
  appendMeteringSample,
  createAudioFormDataFactory,
  createAudioMultipartPart,
  MAX_RECORDING_BYTES,
  normalizeMeteringLevel,
  validateRecordingFile,
  validateRecordingSize,
} from '../media/recorder-utils';
import {
  clampPlaybackRate,
  computeAbLoopAction,
  formatTimeMs,
  normalizeLoopRange,
  PLAYBACK_RATE_PRESETS,
} from '../media/types';

function createMemoryAudioCacheDriver(
  downloader: (
    url: string,
    headers: Record<string, string>,
  ) => Promise<AudioDownloadResponse & { bytes?: number }>,
) {
  const files = new Map<string, number>();
  let indexText: string | null = null;
  let dirExists = false;
  let downloadCalls = 0;
  const deletedFiles: string[] = [];

  const driver: AudioCacheDriver = {
    async ensureCacheDir() {
      dirExists = true;
    },
    getFileUri(fileName: string) {
      return `file:///mock-cache/lyreo-media/audio/${fileName}`;
    },
    async fileExists(fileName: string) {
      return files.has(fileName);
    },
    async getFileSize(fileName: string) {
      return files.get(fileName) ?? 0;
    },
    async deleteFile(fileName: string) {
      deletedFiles.push(fileName);
      files.delete(fileName);
    },
    async moveFile(fromFileName: string, toFileName: string) {
      const size = files.get(fromFileName) ?? 0;
      files.delete(fromFileName);
      files.set(toFileName, size);
    },
    async readIndexText() {
      return indexText;
    },
    async writeIndexText(text: string) {
      indexText = text;
    },
    async purgeCacheDir() {
      files.clear();
      indexText = null;
      dirExists = false;
    },
    async downloadToFile(url: string, partFileName: string, headers: Record<string, string>) {
      downloadCalls += 1;
      files.set(partFileName, 0);
      const response = await downloader(url, headers);
      files.set(partFileName, response.bytes ?? 1024);
      return {
        status: response.status,
        headers: response.headers,
        mimeType: response.mimeType,
      };
    },
    async digestSha256(input: string) {
      return createHash('sha256').update(input).digest('hex');
    },
  };

  return {
    driver,
    files,
    deletedFiles,
    isDirExists: () => dirExists,
    getDownloadCalls: () => downloadCalls,
  };
}

test('clampPlaybackRate bounds speed to 0.5..2.0 and presets cover expected range', () => {
  assert.equal(clampPlaybackRate(0.1), 0.5);
  assert.equal(clampPlaybackRate(3.5), 2.0);
  assert.equal(clampPlaybackRate(1.256), 1.26);
  assert.equal(clampPlaybackRate(Number.NaN), 1.0);
  assert.deepEqual([...PLAYBACK_RATE_PRESETS], [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0]);
});

test('computeAbLoopAction wraps back to startMs when crossing endMs', () => {
  assert.deepEqual(normalizeLoopRange({ startMs: 4000, endMs: 4000 }), null);
  assert.deepEqual(normalizeLoopRange({ startMs: -200, endMs: 2500 }), {
    startMs: 0,
    endMs: 2500,
  });

  const loop = { startMs: 1200, endMs: 3600 };
  assert.deepEqual(computeAbLoopAction(2000, loop), { shouldSeek: false, targetMs: 2000 });
  assert.deepEqual(computeAbLoopAction(3600, loop), { shouldSeek: true, targetMs: 1200 });
  assert.deepEqual(computeAbLoopAction(4100, loop), { shouldSeek: true, targetMs: 1200 });
  assert.deepEqual(computeAbLoopAction(5000, null), { shouldSeek: false, targetMs: 5000 });
});

test('formatTimeMs formats mm:ss cleanly', () => {
  assert.equal(formatTimeMs(-500), '0:00');
  assert.equal(formatTimeMs(0), '0:00');
  assert.equal(formatTimeMs(9000), '0:09');
  assert.equal(formatTimeMs(65000), '1:05');
});

test('audio cache uses deterministic SHA-256 key without ETag and returns file:// URI', async () => {
  const seenAuth: Array<string | undefined> = [];
  const harness = createMemoryAudioCacheDriver(async (_url, headers) => {
    seenAuth.push(headers.Authorization);
    return {
      status: 200,
      headers: { 'Cache-Control': 'no-store' },
      mimeType: 'audio/mpeg',
      bytes: 2048,
    };
  });

  let currentTime = 1_000;
  const cache = createAudioCache({
    driver: harness.driver,
    now: () => currentTime,
  });

  const auth = {
    getValidAccessToken: async () => 'token-1',
    refreshSession: async () => 'token-2',
  };

  const url = 'https://core.lyreo.test/api/v1/lessons/10/audio#fragment';
  const uri1 = await cache.getCachedAudioUri(url, auth, { cacheKey: 'v1' });
  const uri2 = await cache.getCachedAudioUri(
    'https://core.lyreo.test/api/v1/lessons/10/audio',
    auth,
    { cacheKey: 'v1' },
  );

  const expectedDigest = createHash('sha256')
    .update(buildAudioCacheKeyInput(url, 'v1'))
    .digest('hex');

  assert.equal(uri1, `file:///mock-cache/lyreo-media/audio/${expectedDigest}.mp3`);
  assert.equal(uri2, uri1);
  assert.equal(harness.getDownloadCalls(), 1);
  assert.deepEqual(seenAuth, ['Bearer token-1']);
});

test('audio cache deduplicates concurrent in-flight downloads for the same URL', async () => {
  let releaseDownload!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseDownload = resolve;
  });

  const harness = createMemoryAudioCacheDriver(async () => {
    await gate;
    return {
      status: 200,
      headers: {},
      mimeType: 'audio/mp4',
      bytes: 1500,
    };
  });

  const cache = createAudioCache({ driver: harness.driver });
  const auth = {
    getValidAccessToken: async () => 'token-1',
    refreshSession: async () => null,
  };

  const p1 = cache.getCachedAudioUri('https://core.lyreo.test/api/v1/audio/1', auth);
  const p2 = cache.getCachedAudioUri('https://core.lyreo.test/api/v1/audio/1', auth);
  releaseDownload();

  const [uri1, uri2] = await Promise.all([p1, p2]);
  assert.equal(uri1, uri2);
  assert.ok(uri1.endsWith('.m4a'));
  assert.equal(harness.getDownloadCalls(), 1);
});

test('audio cache deletes .part and throws typed error on 403, 404, and 429 Retry-After', async () => {
  let nextStatus = 403;
  let nextHeaders: Record<string, string> = {};

  const harness = createMemoryAudioCacheDriver(async () => ({
    status: nextStatus,
    headers: nextHeaders,
    mimeType: null,
  }));

  const cache = createAudioCache({ driver: harness.driver });
  const auth = {
    getValidAccessToken: async () => 'token-1',
    refreshSession: async () => null,
  };

  await assert.rejects(
    () => cache.getCachedAudioUri('https://core.lyreo.test/a.mp3', auth),
    (err) => err instanceof AudioCacheError && err.kind === 'forbidden' && err.status === 403,
  );
  assert.equal(harness.files.size, 0);

  nextStatus = 404;
  await assert.rejects(
    () => cache.getCachedAudioUri('https://core.lyreo.test/b.mp3', auth),
    (err) => err instanceof AudioCacheError && err.kind === 'notFound' && err.status === 404,
  );
  assert.equal(harness.files.size, 0);

  nextStatus = 429;
  nextHeaders = { 'retry-after': '42' };
  const beforeRateLimit = Date.now();
  await assert.rejects(
    () => cache.getCachedAudioUri('https://core.lyreo.test/c.mp3', auth),
    (err) =>
      err instanceof AudioCacheError
      && err.kind === 'rateLimited'
      && err.status === 429
      && err.retryAfterSeconds === 42,
  );
  assert.equal(harness.files.size, 0);
  assert.ok((sharedRateLimitTracker.getCooldownUntil('media') ?? 0) >= beforeRateLimit + 42_000);
  sharedRateLimitTracker.clear();
});

test('a shared media cooldown blocks network lookahead but keeps downloaded audio playable', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 2048,
  }));
  const cache = createAudioCache({ driver: harness.driver });
  const auth = { getValidAccessToken: async () => 'access', refreshSession: async () => null };
  const first = 'https://core.lyreo.test/api/v1/assessment-sessions/1/media/first';
  const next = 'https://core.lyreo.test/api/v1/assessment-sessions/1/media/next';
  const uri = await cache.getCachedAudioUri(first, auth);
  try {
    sharedRateLimitTracker.recordCooldown('media', 42);
    assert.equal(await cache.getCachedAudioUri(first, auth), uri);
    await assert.rejects(cache.getCachedAudioUri(next, auth), { kind: 'rateLimited', status: 429 });
    assert.equal(harness.getDownloadCalls(), 1);
  } finally {
    sharedRateLimitTracker.clear();
  }
  assert.ok((await cache.getCachedAudioUri(next, auth)).startsWith('file://'));
  assert.equal(harness.getDownloadCalls(), 2);
});

test('audio cache refreshes token once on 401 and retries download once', async () => {
  let attempt = 0;
  const seenTokens: Array<string | undefined> = [];
  const harness = createMemoryAudioCacheDriver(async (_url, headers): Promise<AudioDownloadResponse & { bytes?: number }> => {
    attempt += 1;
    seenTokens.push(headers.Authorization);
    if (attempt === 1) {
      return { status: 401, headers: { 'WWW-Authenticate': 'Bearer' }, mimeType: null };
    }
    return { status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 512 };
  });

  const refreshCalls: Array<string | undefined> = [];
  const cache = createAudioCache({ driver: harness.driver });
  const uri = await cache.getCachedAudioUri('https://core.lyreo.test/audio/retry.mp3', {
    getValidAccessToken: async () => 'stale-token',
    refreshSession: async (failedToken) => {
      refreshCalls.push(failedToken);
      return 'fresh-token';
    },
  });

  assert.ok(uri.startsWith('file://'));
  assert.deepEqual(seenTokens, ['Bearer stale-token', 'Bearer fresh-token']);
  assert.deepEqual(refreshCalls, ['stale-token']);
});

test('audio cache emits account_locked, runs full purge + invalidateSession, and skips refresh when WWW-Authenticate marks locked session (case-insensitive)', async () => {
  let refreshCalls = 0;
  let invalidateCalls = 0;
  let purgeHandlerCalls = 0;
  const lockedEvents: string[] = [];
  const unregister = registerPurgeHandler('audio-cache-locked-test', () => {
    purgeHandlerCalls += 1;
  });
  const unsubscribe = sessionEvents.onSessionEnded((reason) => {
    lockedEvents.push(reason);
  });

  try {
    const harness = createMemoryAudioCacheDriver(async () => ({
      status: 401,
      headers: {
        'www-authenticate': 'Bearer error="invalid_token", error_description="THIS SESSION IS NO LONGER VALID"',
      },
      mimeType: null,
    }));

    const cache = createAudioCache({ driver: harness.driver });
    await assert.rejects(
      () =>
        cache.getCachedAudioUri('https://core.lyreo.test/audio/locked.mp3', {
          getValidAccessToken: async () => 'token-locked',
          refreshSession: async () => {
            refreshCalls += 1;
            return 'should-not-run';
          },
          invalidateSession: async () => {
            invalidateCalls += 1;
          },
        }),
      (err) =>
        err instanceof AudioCacheError
        && err.status === 401
        && err.isLockedSession === true,
    );

    assert.equal(refreshCalls, 0);
    assert.equal(invalidateCalls, 1);
    assert.equal(purgeHandlerCalls, 1);
    assert.deepEqual(lockedEvents, ['account_locked']);
    assert.equal(harness.files.size, 0);
  } finally {
    unregister();
    unsubscribe();
  }
});

test('audio cache emits expired and runs full purge when retry after refresh still returns 401', async () => {
  let invalidateCalls = 0;
  let purgeHandlerCalls = 0;
  const endedEvents: string[] = [];
  const unregister = registerPurgeHandler('audio-cache-expired-test', () => {
    purgeHandlerCalls += 1;
  });
  const unsubscribe = sessionEvents.onSessionEnded((reason) => {
    endedEvents.push(reason);
  });

  try {
    const harness = createMemoryAudioCacheDriver(async () => ({
      status: 401,
      headers: {},
      mimeType: null,
    }));

    const cache = createAudioCache({ driver: harness.driver });
    await assert.rejects(
      () =>
        cache.getCachedAudioUri('https://core.lyreo.test/audio/expired.mp3', {
          getValidAccessToken: async () => 'stale-token',
          refreshSession: async () => 'refreshed-but-rejected',
          invalidateSession: async () => {
            invalidateCalls += 1;
          },
        }),
      (err) => err instanceof AudioCacheError && err.status === 401 && !err.isLockedSession,
    );

    assert.equal(invalidateCalls, 1);
    assert.equal(purgeHandlerCalls, 1);
    assert.deepEqual(endedEvents, ['expired']);
    assert.equal(harness.files.size, 0);
  } finally {
    unregister();
    unsubscribe();
  }
});

test('audio cache enforces LRU eviction at maxBytes and 24h TTL expiration', async () => {
  let currentTime = 1_000;
  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 200,
    headers: {},
    mimeType: 'audio/mpeg',
    bytes: 600,
  }));

  const cache = createAudioCache({
    driver: harness.driver,
    maxBytes: 1000,
    now: () => currentTime,
  });

  const auth = {
    getValidAccessToken: async () => 'token-1',
    refreshSession: async () => null,
  };

  await cache.getCachedAudioUri('https://core.lyreo.test/audio/1.mp3', auth, {
    ttlMs: SHADOWING_AUDIO_CACHE_TTL_MS,
  });
  currentTime += 100;
  await cache.getCachedAudioUri('https://core.lyreo.test/audio/2.mp3', auth, {
    ttlMs: SHADOWING_AUDIO_CACHE_TTL_MS,
  });

  const statsAfterEvict = await cache.getCacheStats();
  assert.equal(statsAfterEvict.entryCount, 1);
  assert.equal(statsAfterEvict.totalBytes, 600);
  assert.equal(harness.getDownloadCalls(), 2);

  // Advance past 24h TTL -> entry 2 expires and re-downloads.
  currentTime += SHADOWING_AUDIO_CACHE_TTL_MS + 1;
  await cache.getCachedAudioUri('https://core.lyreo.test/audio/2.mp3', auth, {
    ttlMs: SHADOWING_AUDIO_CACHE_TTL_MS,
  });
  assert.equal(harness.getDownloadCalls(), 3);
});

test('purgeAudioCache integrates with MOB-03 purge registry', async () => {
  // Importing audio-cache registers the 'audio-cache' purge handler.
  await runRegisteredPurgeHandlers();

  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 200,
    headers: {},
    mimeType: 'audio/mpeg',
    bytes: 512,
  }));
  const cache = createAudioCache({ driver: harness.driver });
  await cache.getCachedAudioUri('https://core.lyreo.test/audio/purge.mp3', {
    getValidAccessToken: async () => 'token-1',
    refreshSession: async () => null,
  });
  assert.equal((await cache.getCacheStats()).entryCount, 1);

  const purgeCacheDir = harness.driver.purgeCacheDir;
  harness.driver.purgeCacheDir = async () => {
    throw new Error('Cache is not writable');
  };
  await assert.rejects(cache.purgeAudioCache(), /Cache is not writable/);
  assert.equal((await cache.getCacheStats()).entryCount, 0);

  harness.driver.purgeCacheDir = purgeCacheDir;
  await cache.purgeAudioCache();
  assert.equal((await cache.getCacheStats()).entryCount, 0);
  assert.equal(harness.files.size, 0);
});

test('recorder-utils validates <= 8 MiB size and creates fresh audio/mp4 FormData factories', async () => {
  assert.deepEqual(validateRecordingSize(null, 100), {
    valid: false,
    reason: 'missing',
    sizeBytes: 0,
    maxBytes: MAX_RECORDING_BYTES,
  });
  assert.deepEqual(validateRecordingSize('file:///rec.m4a', 0), {
    valid: false,
    reason: 'empty',
    sizeBytes: 0,
    maxBytes: MAX_RECORDING_BYTES,
  });
  assert.deepEqual(validateRecordingSize('file:///rec.m4a', MAX_RECORDING_BYTES + 1), {
    valid: false,
    reason: 'tooLarge',
    sizeBytes: MAX_RECORDING_BYTES + 1,
    maxBytes: MAX_RECORDING_BYTES,
  });

  const valid = await validateRecordingFile('file:///rec.m4a', {
    getFileSize: async () => 2048,
  });
  assert.deepEqual(valid, {
    valid: true,
    sizeBytes: 2048,
    maxBytes: MAX_RECORDING_BYTES,
  });

  const sampleBytes = new Uint8Array([1, 2, 3, 4]);
  const part = createAudioMultipartPart('file:///rec.m4a', async () => sampleBytes);
  assert.equal(part.uri, 'file:///rec.m4a');
  assert.equal(part.name, 'recording.m4a');
  assert.equal(part.type, 'audio/mp4');
  assert.deepEqual(await part.bytes(), sampleBytes);

  const makeFormData = createAudioFormDataFactory('file:///rec.m4a', 'audio', {
    readBytes: async () => sampleBytes,
  });
  const fd1 = makeFormData();
  const fd2 = makeFormData();
  assert.notEqual(fd1, fd2);
  assert.ok(fd1 instanceof FormData);

  assert.equal(normalizeMeteringLevel(-60), 0.08);
  assert.equal(normalizeMeteringLevel(0), 1);
  assert.equal(appendMeteringSample([0.1, 0.2, 0.3], -30, 3).length, 3);
});

test('pronunciation opts into a bounded native download without changing existing cache callers', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/mpeg' }));
  const original = harness.driver.downloadToFile;
  let seenTimeout: number | undefined;
  harness.driver.downloadToFile = async (url, file, headers, timeout) => {
    seenTimeout = timeout;
    return original(url, file, headers, timeout);
  };
  const cache = createAudioCache({ driver: harness.driver });
  const auth = { getValidAccessToken: async () => 'fixture-token', refreshSession: async () => null };
  const uri = await cache.getCachedAudioUri('http://localhost:8080/api/v1/lexicon/fixture/audio', auth, { downloadTimeoutMs: 30_000 });
  assert.equal(seenTimeout, 30_000);
  assert.ok(uri.startsWith('file://'));
  await cache.getCachedAudioUri('http://localhost:8080/api/v1/lessons/fixture/audio', auth);
  assert.equal(seenTimeout, undefined);
});

test('treats file:// and blob: URIs as local without triggering downloads', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/mpeg' }));
  const cache = createAudioCache({ driver: harness.driver });
  const auth = { getValidAccessToken: async () => 'fixture-token', refreshSession: async () => null };
  assert.equal(isLocalFileUri('file:///tmp/sample.mp3'), true);
  assert.equal(isLocalFileUri('blob:https://app.lyreo.test/sample-blob'), true);
  assert.equal(isLocalFileUri('https://core.lyreo.test/audio.mp3'), false);
  assert.equal(
    await cache.getCachedAudioUri('blob:https://app.lyreo.test/sample-blob', auth),
    'blob:https://app.lyreo.test/sample-blob',
  );
  assert.equal(harness.getDownloadCalls(), 0);
});

test('audio cache aborts single-subscriber downloads on AbortSignal without breaking shared subscribers', async () => {
  let abortedSignals = 0;
  let releaseDownload!: () => void;
  const gate = new Promise<void>((resolve) => {
    releaseDownload = resolve;
  });

  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 200,
    headers: {},
    mimeType: 'audio/mpeg',
    bytes: 512,
  }));
  const baseDownload = harness.driver.downloadToFile;
  harness.driver.downloadToFile = async (url, partFileName, headers, timeoutMs, signal) => {
    if (signal) {
      signal.addEventListener('abort', () => {
        abortedSignals += 1;
      }, { once: true });
    }
    await gate;
    if (signal?.aborted) {
      throw new AudioCacheError({ kind: 'cancelled' });
    }
    return baseDownload(url, partFileName, headers, timeoutMs, signal);
  };

  const cache = createAudioCache({ driver: harness.driver });
  const auth = { getValidAccessToken: async () => 'token-1', refreshSession: async () => null };

  // Shared download: subscriber 1 aborts, subscriber 2 stays active -> underlying signal must NOT abort
  const c1 = new AbortController();
  const c2 = new AbortController();
  const shared1 = cache.getCachedAudioUri('https://core.lyreo.test/shared.mp3', auth, { signal: c1.signal });
  const shared2 = cache.getCachedAudioUri('https://core.lyreo.test/shared.mp3', auth, { signal: c2.signal });
  c1.abort();
  await assert.rejects(() => shared1, (err) => err instanceof AudioCacheError && err.kind === 'cancelled');
  assert.equal(abortedSignals, 0);
  releaseDownload();
  const okUri = await shared2;
  assert.ok(okUri.endsWith('.mp3'));

  // Sole subscriber aborts -> underlying signal aborts immediately
  let soleAborted = false;
  harness.driver.downloadToFile = async (_url, _part, _headers, _timeout, signal) => {
    signal?.addEventListener('abort', () => { soleAborted = true; }, { once: true });
    await new Promise(() => undefined);
    throw new Error('unreachable');
  };
  const sole = new AbortController();
  const solePromise = cache.getCachedAudioUri('https://core.lyreo.test/sole.mp3', auth, { signal: sole.signal });
  // Allow microtask to start performDownload
  await new Promise((r) => setTimeout(r, 10));
  sole.abort();
  await assert.rejects(() => solePromise, (err) => err instanceof AudioCacheError && err.kind === 'cancelled');
  assert.equal(soleAborted, true);
});

test('foreground playback starts a fresh flight when an aborted warmup finishes late', async () => {
  let release!: () => void;
  let ready!: () => void;
  const started = new Promise<void>((resolve) => { ready = resolve; });
  const delayed = new Promise<void>((resolve) => { release = resolve; });
  let count = 0;
  const harness = createMemoryAudioCacheDriver(async () => {
    if (++count === 1) {
      ready();
      await delayed;
      return { status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 8 };
    }
    return { status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 64 };
  });
  const cache = createAudioCache({ driver: harness.driver });
  const auth = { getValidAccessToken: async () => 'token', refreshSession: async () => null };
  const controller = new AbortController();
  const url = 'https://core.lyreo.test/card.mp3';
  const warm = cache.getCachedAudioUri(url, auth, { signal: controller.signal });
  await started;
  controller.abort();
  await assert.rejects(warm, { kind: 'cancelled' });
  const play = cache.getCachedAudioUri(url, auth);
  await new Promise<void>((resolve) => setImmediate(resolve));
  release();
  assert.match(await play, /\.mp3$/);
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(harness.getDownloadCalls(), 2);
  assert.deepEqual([...harness.files.values()], [64]);
});

const audioFixtureAuth = { getValidAccessToken: async () => 'fixture', refreshSession: async () => null };

test('incomplete audio and over-budget downloads never evict a good clip or become playable', async () => {
  const valid = { status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 32 };
  let next: AudioDownloadResponse & { bytes: number } = valid;
  const harness = createMemoryAudioCacheDriver(async () => next);
  const cache = createAudioCache({ driver: harness.driver, maxBytes: 100 });
  const good = 'https://core.lyreo.test/good.mp3';
  const pending = 'https://core.lyreo.test/incoming.mp3';
  const original = await cache.getCachedAudioUri(good, audioFixtureAuth);
  const invalid: typeof next[] = [
    { ...valid, status: 204, bytes: 0 },
    { ...valid, bytes: 0 },
    { ...valid, status: 206, headers: { 'content-range': 'bytes 0-7/32' }, bytes: 8 },
    { ...valid, headers: { 'Content-Length': '32' }, bytes: 8 },
    { ...valid, bytes: 101 },
  ];
  for (next of invalid) {
    await assert.rejects(cache.getCachedAudioUri(pending, audioFixtureAuth), { kind: 'network' });
    assert.deepEqual([...harness.files.values()], [32]);
    assert.equal(await cache.getCachedAudioUri(good, audioFixtureAuth), original);
  }
  next = valid;
  assert.match(await cache.getCachedAudioUri(pending, audioFixtureAuth), /\.mp3$/);
  assert.equal(harness.getDownloadCalls(), invalid.length + 2);
});

test('whole audio ranges and decoded responses are still cached', async () => {
  const harness = createMemoryAudioCacheDriver(async (url): Promise<AudioDownloadResponse & { bytes: number }> => (
    url.endsWith('range.mp3')
      ? { status: 206, headers: { 'Content-Range': 'bytes 0-31/32' }, mimeType: 'audio/mpeg', bytes: 32 }
      : { status: 200, headers: { 'Content-Encoding': 'gzip', 'Content-Length': '20' }, mimeType: 'audio/mpeg', bytes: 32 }
  ));
  const cache = createAudioCache({ driver: harness.driver });
  for (const name of ['range', 'decoded']) {
    const url = `https://core.lyreo.test/${name}.mp3`;
    await cache.getCachedAudioUri(url, audioFixtureAuth);
    await cache.getCachedAudioUri(url, audioFixtureAuth);
  }
  assert.equal(harness.getDownloadCalls(), 2);
});

test('a degraded audio cache hit is repaired once even with concurrent readers', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 200, headers: {}, mimeType: 'audio/mpeg', bytes: 32,
  }));
  const cache = createAudioCache({ driver: harness.driver });
  const play = () => cache.getCachedAudioUri('https://core.lyreo.test/example.mp3', audioFixtureAuth);
  const uri = await play();
  harness.files.set([...harness.files.keys()][0]!, 8);
  assert.deepEqual(await Promise.all([play(), play()]), [uri, uri]);
  assert.equal(await play(), uri);
  assert.equal(harness.getDownloadCalls(), 2);
  assert.deepEqual([...harness.files.values()], [32]);
});

test('a purge during audio promotion cannot return a stale playback URI to the old session', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/mpeg' }));
  let started!: () => void;
  let release!: () => void;
  const moved = new Promise<void>(resolve => { started = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; });
  const moveFile = harness.driver.moveFile;
  harness.driver.moveFile = async (from, to) => {
    await moveFile(from, to);
    started();
    await resume;
  };
  const cache = createAudioCache({ driver: harness.driver });
  const pending = cache.getCachedAudioUri('https://core.lyreo.test/logout.mp3', audioFixtureAuth);
  await moved;
  const purge = cache.purgeAudioCache();
  release();
  await assert.rejects(pending, { kind: 'purged' });
  await purge;
  assert.equal(harness.files.size, 0);
});

test('a logout while computing an audio key stops the old caller before it can populate the new session cache', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/mpeg' }));
  let release!: (digest: string) => void;
  harness.driver.digestSha256 = () => new Promise((resolve) => { release = resolve; });
  const cache = createAudioCache({ driver: harness.driver });
  const request = cache.getCachedAudioUri('https://core.lyreo.test/pending.mp3', {
    getValidAccessToken: async () => 'token', refreshSession: async () => null,
  });
  await cache.purgeAudioCache();
  release('abc');
  await assert.rejects(request, { kind: 'purged' });
  assert.equal(harness.getDownloadCalls(), 0);
  assert.equal(harness.files.size, 0);
});

test('a locked 401 cannot invalidate a new session if logout runs during temporary file cleanup', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({
    status: 401,
    headers: { 'WWW-Authenticate': 'Bearer error="invalid_token", error_description="This session is no longer valid"' },
    mimeType: null,
  }));
  let release!: () => void;
  let started!: () => void;
  const cleaning = new Promise<void>(resolve => { started = resolve; });
  const waitForLogout = new Promise<void>(resolve => { release = resolve; });
  const remove = harness.driver.deleteFile;
  harness.driver.deleteFile = async name => {
    started();
    await waitForLogout;
    await remove(name);
  };
  let invalidations = 0;
  const cache = createAudioCache({ driver: harness.driver });
  const request = cache.getCachedAudioUri('https://core.lyreo.test/old.mp3', {
    getValidAccessToken: async () => 'old-token',
    refreshSession: async () => null,
    invalidateSession: async () => { invalidations++; },
  });
  await cleaning;
  await cache.purgeAudioCache();
  release();
  await assert.rejects(request, { kind: 'purged' });
  assert.equal(invalidations, 0);
});

test('a late first playback preserves Core’s absolute deadline through cache hits and a fresh index load', async () => {
  let time = 10_000;
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/wav' }));
  const options = { driver: harness.driver, now: () => time };
  const cache = createAudioCache(options);
  const auth = { getValidAccessToken: async () => 'fixture', refreshSession: async () => null };
  const url = 'https://core.lyreo.test/api/v1/shadowing-attempts/one/audio';
  const access = { expiresAtMs: time + 60_000, ttlMs: SHADOWING_AUDIO_CACHE_TTL_MS };
  const first = await cache.getCachedAudioUri(url, auth, access);
  time += 59_000;
  assert.equal(await cache.getCachedAudioUri(url, auth, access), first);
  assert.equal(harness.getDownloadCalls(), 1);
  time += 1_000;
  const restored = createAudioCache(options);
  assert.deepEqual(await restored.getCacheStats(), { entryCount: 0, totalBytes: 0 });
  assert.equal(harness.files.size, 0);
  await assert.rejects(restored.getCachedAudioUri(url, auth, access), { kind: 'notFound' });
  assert.equal(harness.getDownloadCalls(), 1);
  await cache.purgeAudioCache();
});

test('expired, invalid and missing Shadowing deadlines cannot initiate downloads', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/wav' }));
  const cache = createAudioCache({ driver: harness.driver, now: () => 10_000 });
  const auth = { getValidAccessToken: async () => 'fixture', refreshSession: async () => null };
  const url = 'https://core.lyreo.test/api/v1/shadowing-attempts/expired/audio';
  for (const expiresAtMs of [10_000, 0, Number.NaN, undefined]) {
    await assert.rejects(cache.getCachedAudioUri(url, auth, { expiresAtMs }), { kind: 'notFound' });
  }
  assert.equal(harness.getDownloadCalls(), 0);
  assert.equal(harness.files.size, 0);
});

test('a download that completes after Core expiry leaves neither a playable URI nor a temporary file', async () => {
  let time = 20_000;
  const harness = createMemoryAudioCacheDriver(async () => {
    time += 3_000;
    return { status: 200, headers: {}, mimeType: 'audio/wav' };
  });
  const cache = createAudioCache({ driver: harness.driver, now: () => time });
  const auth = { getValidAccessToken: async () => 'fixture', refreshSession: async () => null };
  await assert.rejects(cache.getCachedAudioUri('https://core.lyreo.test/api/v1/shadowing-attempts/late/audio',
    auth, { expiresAtMs: time + 2_000 }), { kind: 'notFound' });
  assert.equal(harness.getDownloadCalls(), 1);
  assert.equal(harness.files.size, 0);
  assert.equal((await cache.getCacheStats()).entryCount, 0);
});

test('the expiry timer removes recordings without a player, retrying a failed deletion without exposing audio', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let time = 20_000;
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/wav' }));
  const cache = createAudioCache({ driver: harness.driver, now: () => time });
  const auth = { getValidAccessToken: async () => 'fixture', refreshSession: async () => null };
  const url = 'https://core.lyreo.test/api/v1/shadowing-attempts/idle/audio';
  const remove = harness.driver.deleteFile;
  const access = { expiresAtMs: time + 1_000 };
  await cache.getCachedAudioUri(url, auth, access);
  let attempts = 0;
  harness.driver.deleteFile = async name => {
    if (++attempts === 1) throw new Error('Temporary filesystem error');
    await remove(name);
  };
  time += 1_000;
  t.mock.timers.tick(1_000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(attempts, 1);
  await assert.rejects(cache.getCachedAudioUri(url, auth, { expiresAtMs: time + 500 }), { kind: 'notFound' });
  time += 60_000;
  t.mock.timers.tick(60_000);
  await new Promise<void>(resolve => setImmediate(resolve));
  assert.equal(attempts, 2);
  assert.equal(harness.files.size, 0);
  assert.equal((await cache.getCacheStats()).entryCount, 0);
});

test('legacy Shadowing entries without a known deadline are purged on first cache access, not lesson audio', async () => {
  const harness = createMemoryAudioCacheDriver(async () => ({ status: 200, headers: {}, mimeType: 'audio/wav' }));
  const audio = { sizeBytes: 10, createdAt: 10_000, lastAccessedAt: 10_000 };
  const entries = {
    old: { ...audio, key: 'old', fileName: 'old.wav', url: 'https://core.lyreo.test/api/v1/shadowing-attempts/old/audio' },
    ref: { ...audio, key: 'ref', fileName: 'ref.wav', url: 'https://core.lyreo.test/lesson.wav' },
  };
  harness.files.set('old.wav', 10);
  harness.files.set('ref.wav', 10);
  await harness.driver.writeIndexText(JSON.stringify({ version: 1, entries }));
  const cache = createAudioCache({ driver: harness.driver, now: () => 11_000 });
  assert.deepEqual(await cache.getCacheStats(), { entryCount: 1, totalBytes: 10 });
  assert.deepEqual([...harness.files.keys()], ['ref.wav']);
});
