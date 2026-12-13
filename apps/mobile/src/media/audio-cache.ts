import { runFullPurgePipeline } from '@/api/full-purge';
import { registerPurgeHandler } from '@/api/purge-registry';
import { sharedRateLimitTracker } from '@/api/rate-limit';
import { sessionEvents } from '@/auth/session-events';
import { type MediaAuthAdapter, refreshMediaToken } from './types';

export const AUDIO_CACHE_MAX_BYTES = 150 * 1024 * 1024;
export const SHADOWING_AUDIO_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
export const LOCKED_SESSION_MARKER = 'This session is no longer valid';

export type AudioCacheErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'rateLimited'
  | 'network'
  | 'server'
  | 'purged'
  | 'cancelled'
  | 'unknown';

export type AudioCacheErrorOptions = {
  kind: AudioCacheErrorKind;
  status?: number;
  retryAfterSeconds?: number;
  isLockedSession?: boolean;
  message?: string;
  cause?: unknown;
};

export class AudioCacheError extends Error {
  readonly kind: AudioCacheErrorKind;
  readonly status?: number;
  readonly retryAfterSeconds?: number;
  readonly isLockedSession: boolean;
  override readonly cause?: unknown;

  constructor(options: AudioCacheErrorOptions) {
    super(options.message ?? `Audio cache request failed (${options.kind})`);
    this.name = 'AudioCacheError';
    this.kind = options.kind;
    this.status = options.status;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.isLockedSession = Boolean(options.isLockedSession);
    this.cause = options.cause;
  }
}

export type AudioCacheEntry = {
  key: string;
  url: string;
  fileName: string;
  sizeBytes: number;
  createdAt: number;
  lastAccessedAt: number;
  ttlMs?: number;
  expiresAtMs?: number;
};

export type AudioCacheIndex = {
  version: 1;
  entries: Record<string, AudioCacheEntry>;
};

export type AudioDownloadResponse = {
  status: number;
  headers: Record<string, string>;
  mimeType: string | null;
};

export type AudioCacheDriver = {
  ensureCacheDir: () => Promise<void>;
  getFileUri: (fileName: string) => string;
  fileExists: (fileName: string) => Promise<boolean>;
  getFileSize: (fileName: string) => Promise<number>;
  deleteFile: (fileName: string) => Promise<void>;
  moveFile: (fromFileName: string, toFileName: string) => Promise<void>;
  readIndexText: () => Promise<string | null>;
  writeIndexText: (text: string) => Promise<void>;
  purgeCacheDir: () => Promise<void>;
  downloadToFile: (
    url: string,
    partFileName: string,
    headers: Record<string, string>,
    timeoutMs?: number,
    signal?: AbortSignal,
  ) => Promise<AudioDownloadResponse>;
  digestSha256: (input: string) => Promise<string>;
};

export type AudioCacheOptions = {
  driver?: AudioCacheDriver;
  maxBytes?: number;
  now?: () => number;
  onAccountLocked?: () => void;
};

export type GetCachedAudioOptions = {
  cacheKey?: string;
  ttlMs?: number;
  expiresAtMs?: number;
  downloadTimeoutMs?: number;
  signal?: AbortSignal;
};

export type AudioCacheStats = {
  entryCount: number;
  totalBytes: number;
};

const KNOWN_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.m4a',
  '.aac',
  '.wav',
  '.ogg',
  '.opus',
  '.mp4',
  '.caf',
  '.webm',
]);

export function normalizeAudioUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

export function buildAudioCacheKeyInput(url: string, cacheKey?: string): string {
  return `${normalizeAudioUrl(url)}|${cacheKey ?? ''}`;
}

export function isLocalFileUri(uri: string): boolean {
  return uri.startsWith('file://') || uri.startsWith('blob:');
}

function getHeaderCaseInsensitive(
  headers: Record<string, string>,
  targetName: string,
): string | undefined {
  const lowered = targetName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lowered) {
      return value;
    }
  }
  return undefined;
}

// Playback reuses one file for the entire clip. Never promote a successful
// HTTP response that only contains a fragment (or no audio at all).
function hasCompleteAudio({ status, headers }: AudioDownloadResponse, size: number): boolean {
  if (!Number.isSafeInteger(size) || size <= 0) return false;
  if (status === 206) {
    const range = getHeaderCaseInsensitive(headers, 'Content-Range')?.trim().toLowerCase();
    if (range !== `bytes 0-${size - 1}/${size}`) return false;
  } else if (status !== 200) return false;

  // Native and web transports can decode content before reporting file size.
  const encoding = getHeaderCaseInsensitive(headers, 'Content-Encoding')?.trim().toLowerCase();
  const length = getHeaderCaseInsensitive(headers, 'Content-Length');
  return (!!encoding && encoding !== 'identity') || length === undefined || Number(length) === size;
}

export function parseRetryAfterSeconds(headers: Record<string, string>): number | undefined {
  const raw = getHeaderCaseInsensitive(headers, 'Retry-After');
  if (!raw) return undefined;
  const parsed = Number(raw.trim());
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }
  return undefined;
}

export function isLockedSessionHeaders(headers: Record<string, string>): boolean {
  const wwwAuth = getHeaderCaseInsensitive(headers, 'WWW-Authenticate');
  if (!wwwAuth) return false;
  return wwwAuth.toLowerCase().includes(LOCKED_SESSION_MARKER.toLowerCase());
}

function inferAudioExtension(
  url: string,
  mimeType: string | null,
  headers: Record<string, string>,
): string {
  const contentType = (mimeType ?? getHeaderCaseInsensitive(headers, 'Content-Type') ?? '').toLowerCase();
  if (contentType.includes('audio/mp4') || contentType.includes('audio/m4a') || contentType.includes('audio/x-m4a')) {
    return '.m4a';
  }
  if (contentType.includes('audio/aac')) return '.aac';
  if (contentType.includes('audio/mpeg') || contentType.includes('audio/mp3')) return '.mp3';
  if (contentType.includes('audio/wav') || contentType.includes('audio/x-wav')) return '.wav';
  if (contentType.includes('audio/ogg')) return '.ogg';
  if (contentType.includes('audio/opus')) return '.opus';
  if (contentType.includes('audio/webm')) return '.webm';

  try {
    const pathname = new URL(url).pathname;
    const dotIndex = pathname.lastIndexOf('.');
    if (dotIndex !== -1) {
      const ext = pathname.slice(dotIndex).toLowerCase();
      if (KNOWN_AUDIO_EXTENSIONS.has(ext)) {
        return ext;
      }
    }
  } catch {
    // Non-URL string: fall through to default extension.
  }
  return '.mp3';
}

function errorKindForStatus(status: number): AudioCacheErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'notFound';
  if (status === 429) return 'rateLimited';
  if (status >= 500) return 'server';
  return 'unknown';
}

function createEmptyIndex(): AudioCacheIndex {
  return { version: 1, entries: {} };
}

function parseIndexText(text: string | null): AudioCacheIndex {
  if (!text) return createEmptyIndex();
  try {
    const parsed: unknown = JSON.parse(text);
    if (
      typeof parsed === 'object'
      && parsed !== null
      && (parsed as { version?: unknown }).version === 1
      && typeof (parsed as { entries?: unknown }).entries === 'object'
      && (parsed as { entries?: unknown }).entries !== null
    ) {
      return parsed as AudioCacheIndex;
    }
  } catch {
    // Corrupt metadata resets cleanly without crashing playback.
  }
  return createEmptyIndex();
}

export function createExpoAudioCacheDriver(): AudioCacheDriver {
  const INDEX_FILE_NAME = 'index.json';

  function loadFs() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system') as typeof import('expo-file-system');
  }

  function loadLegacyFs() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  }

  function loadCrypto() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-crypto') as typeof import('expo-crypto');
  }

  function getCacheDirectory() {
    const fs = loadFs();
    return new fs.Directory(fs.Paths.cache, 'lyreo-media', 'audio');
  }

  function getFileHandle(fileName: string) {
    const fs = loadFs();
    const dir = getCacheDirectory();
    return new fs.File(dir, fileName);
  }

  return {
    async ensureCacheDir() {
      const dir = getCacheDirectory();
      dir.create({ intermediates: true, idempotent: true });
    },
    getFileUri(fileName: string) {
      return getFileHandle(fileName).uri;
    },
    async fileExists(fileName: string) {
      const file = getFileHandle(fileName);
      return file.exists;
    },
    async getFileSize(fileName: string) {
      const file = getFileHandle(fileName);
      return file.exists ? file.size : 0;
    },
    async deleteFile(fileName: string) {
      const file = getFileHandle(fileName);
      if (file.exists) {
        file.delete();
      }
    },
    async moveFile(fromFileName: string, toFileName: string) {
      const fromFile = getFileHandle(fromFileName);
      const toFile = getFileHandle(toFileName);
      if (toFile.exists) {
        toFile.delete();
      }
      fromFile.move(toFile);
    },
    async readIndexText() {
      const file = getFileHandle(INDEX_FILE_NAME);
      if (!file.exists) return null;
      return file.text();
    },
    async writeIndexText(text: string) {
      const file = getFileHandle(INDEX_FILE_NAME);
      if (!file.exists) {
        file.create({ intermediates: true, overwrite: true });
      }
      file.write(text);
    },
    async purgeCacheDir() {
      const dir = getCacheDirectory();
      if (dir.exists) {
        dir.delete();
      }
    },
    async downloadToFile(url: string, partFileName: string, headers: Record<string, string>, timeoutMs?: number, signal?: AbortSignal) {
      if (signal?.aborted) {
        throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' });
      }
      const legacyFs = loadLegacyFs();
      const partFile = getFileHandle(partFileName);
      if (timeoutMs === undefined && !signal) {
        const result = await legacyFs.downloadAsync(url, partFile.uri, { headers });
        return { status: result.status, headers: result.headers ?? {}, mimeType: result.mimeType ?? null };
      }
      // Opt-in deadline or AbortSignal cancellation using resumable task.
      const task = legacyFs.createDownloadResumable(url, partFile.uri, { headers });
      const downloading = task.downloadAsync();
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let detachAbort: (() => void) | undefined;
      const interruptPromise = new Promise<never>((_, reject) => {
        const abortTask = (reason: AudioCacheError) => {
          if (stopped) return;
          stopped = true;
          void task.cancelAsync().catch(() => undefined);
          reject(reason);
        };
        if (timeoutMs !== undefined) {
          timer = setTimeout(() => {
            abortTask(new AudioCacheError({ kind: 'network', message: 'Audio download timed out' }));
          }, Math.max(1, Math.min(60_000, timeoutMs)));
        }
        if (signal) {
          const onAbort = () => abortTask(new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' }));
          signal.addEventListener('abort', onAbort, { once: true });
          detachAbort = () => signal.removeEventListener('abort', onAbort);
        }
      });
      void downloading.finally(() => {
        if (stopped && partFile.exists) partFile.delete();
      }).catch(() => undefined);
      let result;
      try { result = await Promise.race([downloading, interruptPromise]); }
      finally {
        if (timer !== undefined) clearTimeout(timer);
        detachAbort?.();
      }
      if (!result) throw new AudioCacheError({ kind: 'network' });
      return {
        status: result.status,
        headers: result.headers ?? {},
        mimeType: result.mimeType ?? null,
      };
    },
    async digestSha256(input: string) {
      const Crypto = loadCrypto();
      return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
    },
  };
}

function resolveExpoFileUri(fileName: string): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('expo-file-system') as typeof import('expo-file-system');
  const dir = new fs.Directory(fs.Paths.cache, 'lyreo-media', 'audio');
  return new fs.File(dir, fileName).uri;
}

function fallbackHexDigest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function createWebAudioCacheDriver(): AudioCacheDriver {
  let indexText: string | null = null;
  const staged = new Map<string, { blob: Blob; sizeBytes: number }>();
  const stored = new Map<string, { blobUrl: string; sizeBytes: number }>();

  return {
    async ensureCacheDir() {},
    getFileUri(fileName: string) {
      return stored.get(fileName)?.blobUrl ?? '';
    },
    async fileExists(fileName: string) {
      return stored.has(fileName) || staged.has(fileName);
    },
    async getFileSize(fileName: string) {
      return stored.get(fileName)?.sizeBytes ?? staged.get(fileName)?.sizeBytes ?? 0;
    },
    async deleteFile(fileName: string) {
      staged.delete(fileName);
      const entry = stored.get(fileName);
      if (entry) {
        URL.revokeObjectURL(entry.blobUrl);
        stored.delete(fileName);
      }
    },
    async moveFile(fromFileName: string, toFileName: string) {
      const stagedEntry = staged.get(fromFileName);
      if (!stagedEntry) {
        throw new Error(`Missing staged web audio file: ${fromFileName}`);
      }
      staged.delete(fromFileName);
      const previous = stored.get(toFileName);
      if (previous) {
        URL.revokeObjectURL(previous.blobUrl);
      }
      stored.set(toFileName, {
        blobUrl: URL.createObjectURL(stagedEntry.blob),
        sizeBytes: stagedEntry.sizeBytes,
      });
    },
    async readIndexText() {
      return indexText;
    },
    async writeIndexText(text: string) {
      indexText = text;
    },
    async purgeCacheDir() {
      staged.clear();
      for (const entry of stored.values()) {
        URL.revokeObjectURL(entry.blobUrl);
      }
      stored.clear();
      indexText = null;
    },
    async downloadToFile(url: string, partFileName: string, headers: Record<string, string>, timeoutMs?: number, signal?: AbortSignal) {
      if (signal?.aborted) {
        throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' });
      }
      const controller = (timeoutMs !== undefined || signal) ? new AbortController() : null;
      const onExternalAbort = () => controller?.abort();
      if (signal && controller) {
        signal.addEventListener('abort', onExternalAbort, { once: true });
      }
      const timer = (controller && timeoutMs !== undefined)
        ? setTimeout(() => controller.abort(), Math.max(1, Math.min(60_000, timeoutMs)))
        : undefined;
      try {
        const res = await fetch(url, { headers, signal: controller?.signal });
        const responseHeaders: Record<string, string> = {};
        res.headers.forEach((value, key) => {
          responseHeaders[key] = value;
        });
        const mimeType = res.headers.get('content-type');
        if (res.ok) {
          const blob = await res.blob();
          staged.set(partFileName, { blob, sizeBytes: blob.size });
        }
        return { status: res.status, headers: responseHeaders, mimeType };
      } catch (error) {
        if (signal?.aborted) {
          throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled', cause: error });
        }
        throw error;
      } finally {
        if (timer !== undefined) clearTimeout(timer);
        if (signal && controller) {
          signal.removeEventListener('abort', onExternalAbort);
        }
      }
    },
    async digestSha256(input: string) {
      const subtle = globalThis.crypto?.subtle;
      if (subtle && typeof TextEncoder !== 'undefined') {
        const digest = await subtle.digest('SHA-256', new TextEncoder().encode(input));
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      }
      return fallbackHexDigest(input);
    },
  };
}

function isAttemptAudio(url: string) {
  return /\/api\/v1\/shadowing-attempts\/[^/]+\/audio(?:[?#]|$)/.test(url);
}

function isWebRuntime(): boolean {
  return typeof document !== 'undefined' && typeof URL?.createObjectURL === 'function';
}

export function createAudioCache(options: AudioCacheOptions = {}) {
  const maxBytes = options.maxBytes ?? AUDIO_CACHE_MAX_BYTES;
  const now = options.now ?? (() => Date.now());

  let customDriver = options.driver;
  let expoDriver: AudioCacheDriver | null = null;
  let webDriver: AudioCacheDriver | null = null;
  let loadedIndex: AudioCacheIndex | null = null;
  let metadataQueue: Promise<void> = Promise.resolve();
  let generation = 0;
  let expiryTimer: ReturnType<typeof setTimeout> | undefined;
  let nextExpiry = Infinity;
  let partNonceSeq = 0;
  type InFlightDownload = {
    promise: Promise<string>;
    controller: AbortController;
    subscribers: number;
  };
  const inFlightDownloads = new Map<string, InFlightDownload>();

  function getDriver(): AudioCacheDriver {
    if (customDriver) return customDriver;
    if (isWebRuntime()) {
      if (!webDriver) {
        webDriver = createWebAudioCacheDriver();
      }
      return webDriver;
    }
    if (!expoDriver) {
      expoDriver = createExpoAudioCacheDriver();
    }
    return expoDriver;
  }

  async function resolveUri(fileName: string): Promise<string> {
    if (customDriver) {
      return customDriver.getFileUri(fileName);
    }
    if (isWebRuntime()) {
      return getDriver().getFileUri(fileName);
    }
    return resolveExpoFileUri(fileName);
  }

  function serializeMetadata<T>(task: () => Promise<T>): Promise<T> {
    const next = metadataQueue.then(task);
    metadataQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  async function loadIndexUnsafe(): Promise<AudioCacheIndex> {
    if (!loadedIndex) {
      await getDriver().ensureCacheDir();
      const raw = await getDriver().readIndexText();
      loadedIndex = parseIndexText(raw);
      await pruneRecordingsUnsafe(loadedIndex);
    } else if (now() >= nextExpiry) {
      await pruneRecordingsUnsafe(loadedIndex);
    }
    return loadedIndex;
  }

  async function persistIndexUnsafe(index: AudioCacheIndex): Promise<void> {
    await getDriver().ensureCacheDir();
    await getDriver().writeIndexText(JSON.stringify(index));
  }

  // One timer for all recordings. Recheck on cold load and on first access after
  // suspension. Legacy attempt entries have no trustworthy server deadline.
  async function pruneRecordingsUnsafe(index: AudioCacheIndex): Promise<void> {
    clearTimeout(expiryTimer);
    nextExpiry = Infinity;
    let changed = false;
    for (const entry of Object.values(index.entries)) {
      if (!entry || typeof entry.url !== 'string' || typeof entry.fileName !== 'string') continue;
      const deadline = entry.expiresAtMs;
      if (deadline === undefined && !isAttemptAudio(entry.url)) continue;
      if (deadline !== undefined && Number.isFinite(deadline) && deadline > now()) {
        nextExpiry = Math.min(nextExpiry, deadline);
        continue;
      }
      try {
        await getDriver().deleteFile(entry.fileName);
      } catch {
        // Keep a reference for retry instead of orphaning a recording on disk.
        nextExpiry = Math.min(nextExpiry, now() + 60_000);
        continue;
      }
      delete index.entries[entry.key];
      changed = true;
    }
    if (Number.isFinite(nextExpiry)) {
      expiryTimer = setTimeout(() => {
        void serializeMetadata(async () => {
          if (loadedIndex === index) await pruneRecordingsUnsafe(index);
        }).catch(() => undefined);
      }, Math.min(SHADOWING_AUDIO_CACHE_TTL_MS, Math.max(1, nextExpiry - now())));
    }
    if (changed) await persistIndexUnsafe(index);
  }

  function assertAvailable(url: string, expiresAtMs?: number) {
    if (expiresAtMs === undefined ? isAttemptAudio(url) : !Number.isFinite(expiresAtMs) || expiresAtMs <= now()) {
      throw new AudioCacheError({ kind: 'notFound', status: 404 });
    }
  }

  function isEntryExpired(entry: AudioCacheEntry, overrideTtlMs?: number): boolean {
    const effectiveTtl = overrideTtlMs ?? entry.ttlMs;
    if (effectiveTtl == null || effectiveTtl <= 0) return false;
    return now() - entry.createdAt >= effectiveTtl;
  }

  async function evictIfOverBudgetUnsafe(index: AudioCacheIndex): Promise<void> {
    const entries = Object.values(index.entries);
    let totalBytes = entries.reduce((sum, item) => sum + item.sizeBytes, 0);
    if (totalBytes <= maxBytes) return;

    entries.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    for (const candidate of entries) {
      if (totalBytes <= maxBytes) break;
      await getDriver().deleteFile(candidate.fileName).catch(() => undefined);
      delete index.entries[candidate.key];
      totalBytes -= candidate.sizeBytes;
    }
  }

  async function computeCacheKey(url: string, cacheKey?: string): Promise<string> {
    const input = buildAudioCacheKeyInput(url, cacheKey);
    return getDriver().digestSha256(input);
  }

  async function performDownload(
    url: string,
    key: string,
    auth: MediaAuthAdapter,
    ttlMs: number | undefined,
    expiresAtMs: number | undefined,
    partNonce: number,
    timeoutMs?: number,
    signal?: AbortSignal,
  ): Promise<string> {
    const startGeneration = generation;
    const driver = getDriver();
    await driver.ensureCacheDir();

    const partFileName = `${key}.${partNonce}.part`;

    const cleanupPart = async () => {
      await driver.deleteFile(partFileName).catch(() => undefined);
    };

    const discardFailedResponse = async () => {
      await cleanupPart();
      // Logout can finish while native file I/O is pending. An old 401 or 429
      // must not refresh, invalidate or throttle the session that replaced it.
      if (startGeneration !== generation) throw new AudioCacheError({ kind: 'purged' });
      if (signal?.aborted) throw new AudioCacheError({ kind: 'cancelled' });
    };

    const runDownloadAttempt = async (token: string): Promise<AudioDownloadResponse> => {
      if (signal?.aborted) {
        throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' });
      }
      assertAvailable(url, expiresAtMs);
      try {
        const response = await driver.downloadToFile(url, partFileName, {
          Authorization: `Bearer ${token}`,
        }, timeoutMs, signal);
        // Native cancellation can finish late, including a stale 401 from the old session.
        if (signal?.aborted) throw new AudioCacheError({ kind: 'cancelled' });
        return response;
      } catch (error) {
        await cleanupPart();
        if (error instanceof AudioCacheError && error.kind === 'cancelled') {
          throw error;
        }
        if (signal?.aborted) {
          throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled', cause: error });
        }
        throw new AudioCacheError({ kind: 'network', cause: error });
      }
    };

    let accessToken = await auth.getValidAccessToken().catch((error) => {
      throw new AudioCacheError({ kind: 'network', cause: error });
    });
    if (!accessToken) {
      throw new AudioCacheError({
        kind: 'unauthorized',
        status: 401,
        message: 'Authentication required to download audio',
      });
    }

    let response = await runDownloadAttempt(accessToken);

    if (response.status === 401) {
      await discardFailedResponse();
      const handleLockedSession = async () => {
        await purgeAudioCache().catch(() => undefined);
        await runFullPurgePipeline({
          reason: 'account_locked',
          invalidateSession: auth.invalidateSession,
          emitEvent: !options.onAccountLocked,
        }).catch(() => undefined);
        options.onAccountLocked?.();
      };

      if (isLockedSessionHeaders(response.headers)) {
        await handleLockedSession();
        throw new AudioCacheError({
          kind: 'unauthorized',
          status: 401,
          isLockedSession: true,
          message: 'This session is no longer valid',
        });
      }

      const refreshedToken = await refreshMediaToken(auth.refreshSession, accessToken).catch((error) => {
        throw new AudioCacheError({ kind: 'network', cause: error });
      });

      if (!refreshedToken) {
        throw new AudioCacheError({
          kind: 'unauthorized',
          status: 401,
          message: 'Session refresh did not return a valid token',
        });
      }

      response = await runDownloadAttempt(refreshedToken);

      if (response.status === 401) {
        await discardFailedResponse();
        if (isLockedSessionHeaders(response.headers)) {
          await handleLockedSession();
          throw new AudioCacheError({
            kind: 'unauthorized',
            status: 401,
            isLockedSession: true,
            message: 'This session is no longer valid',
          });
        }
        await purgeAudioCache().catch(() => undefined);
        await runFullPurgePipeline({
          reason: 'expired',
          invalidateSession: auth.invalidateSession,
        }).catch(() => undefined);
        throw new AudioCacheError({
          kind: 'unauthorized',
          status: 401,
          message: 'Audio download remained unauthorized after token refresh',
        });
      }
    }

    if (response.status < 200 || response.status >= 300) {
      await discardFailedResponse();
      const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
      if (response.status === 429) sharedRateLimitTracker.recordCooldown('media', retryAfterSeconds);
      throw new AudioCacheError({
        kind: errorKindForStatus(response.status),
        status: response.status,
        retryAfterSeconds,
      });
    }

    if (startGeneration !== generation) {
      await cleanupPart();
      throw new AudioCacheError({
        kind: 'purged',
        message: 'Audio cache was purged during download',
      });
    }

    const sizeBytes = await driver.getFileSize(partFileName);
    if (!hasCompleteAudio(response, sizeBytes) || sizeBytes > maxBytes) {
      await discardFailedResponse();
      throw new AudioCacheError({
        kind: 'network',
        status: response.status,
        message: sizeBytes > maxBytes ? 'Audio exceeds cache capacity' : 'Incomplete audio download',
      });
    }

    const extension = inferAudioExtension(url, response.mimeType, response.headers);
    const finalFileName = `${key}${extension}`;

    return serializeMetadata(async () => {
      if (startGeneration !== generation) {
        await cleanupPart();
        throw new AudioCacheError({
          kind: 'purged',
          message: 'Audio cache was purged during download',
        });
      }

      if (signal?.aborted) {
        await cleanupPart();
        throw new AudioCacheError({ kind: 'cancelled' });
      }
      if (expiresAtMs !== undefined && expiresAtMs <= now()) {
        await cleanupPart();
        throw new AudioCacheError({ kind: 'notFound', status: 404 });
      }
      await driver.moveFile(partFileName, finalFileName);
      if (startGeneration !== generation) throw new AudioCacheError({ kind: 'purged' });
      const timestamp = now();

      const index = await loadIndexUnsafe();
      const previous = index.entries[key];
      if (previous && previous.fileName !== finalFileName) {
        await driver.deleteFile(previous.fileName).catch(() => undefined);
      }

      index.entries[key] = {
        key,
        url: normalizeAudioUrl(url),
        fileName: finalFileName,
        sizeBytes,
        createdAt: timestamp,
        lastAccessedAt: timestamp,
        ttlMs,
        expiresAtMs: expiresAtMs === undefined ? undefined : Math.min(expiresAtMs, timestamp + SHADOWING_AUDIO_CACHE_TTL_MS),
      };

      await evictIfOverBudgetUnsafe(index);
      if (expiresAtMs !== undefined) await pruneRecordingsUnsafe(index);
      await persistIndexUnsafe(index);
      const uri = await resolveUri(finalFileName);
      if (startGeneration !== generation) throw new AudioCacheError({ kind: 'purged' });
      if (expiresAtMs !== undefined && expiresAtMs <= now()) {
        await pruneRecordingsUnsafe(index);
        throw new AudioCacheError({ kind: 'notFound', status: 404 });
      }
      return uri;
    });
  }

  async function getCachedAudioUri(
    url: string,
    auth: MediaAuthAdapter,
    requestOptions: GetCachedAudioOptions = {},
  ): Promise<string> {
    if (isLocalFileUri(url)) {
      return url;
    }

    const normalizedUrl = normalizeAudioUrl(url);
    if (!normalizedUrl) {
      throw new AudioCacheError({ kind: 'unknown', message: 'Audio URL is empty' });
    }

    const { expiresAtMs } = requestOptions;
    assertAvailable(normalizedUrl, expiresAtMs);
    // A purge can run while hashing, before a flight has registered its controller.
    const requestGeneration = generation;
    const key = await computeCacheKey(normalizedUrl, requestOptions.cacheKey);

    const existingUri = await serializeMetadata(async () => {
      if (requestGeneration !== generation) throw new AudioCacheError({ kind: 'purged' });
      const index = await loadIndexUnsafe();
      const entry = index.entries[key];
      if (!entry) return null;
      // A failed filesystem delete must never make an expired entry playable.
      assertAvailable(entry.url, entry.expiresAtMs);

      if (isEntryExpired(entry, requestOptions.ttlMs)) {
        await getDriver().deleteFile(entry.fileName).catch(() => undefined);
        delete index.entries[key];
        await persistIndexUnsafe(index);
        return null;
      }

      const sizeBytes = await getDriver().getFileSize(entry.fileName);
      if (sizeBytes <= 0 || sizeBytes !== entry.sizeBytes) {
        await getDriver().deleteFile(entry.fileName).catch(() => undefined);
        delete index.entries[key];
        await persistIndexUnsafe(index);
        return null;
      }

      if (expiresAtMs !== undefined && expiresAtMs < (entry.expiresAtMs ?? Infinity)) {
        entry.expiresAtMs = expiresAtMs;
        await pruneRecordingsUnsafe(index);
      }
      entry.lastAccessedAt = now();
      await persistIndexUnsafe(index);
      return resolveUri(entry.fileName);
    });

    if (requestGeneration !== generation) throw new AudioCacheError({ kind: 'purged' });
    if (requestOptions.signal?.aborted) {
      throw new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' });
    }
    assertAvailable(normalizedUrl, expiresAtMs);
    if (existingUri) return existingUri;

    const awaitFlight = (flight: InFlightDownload) => {
      const callerSignal = requestOptions.signal;
      flight.subscribers += 1;
      if (!callerSignal) {
        return flight.promise.finally(() => {
          flight.subscribers = Math.max(0, flight.subscribers - 1);
        });
      }
      let settled = false;
      return new Promise<string>((resolve, reject) => {
        const releaseSubscriber = () => {
          if (settled) return;
          settled = true;
          callerSignal.removeEventListener('abort', onAbort);
          flight.subscribers = Math.max(0, flight.subscribers - 1);
          if (flight.subscribers === 0) {
            flight.controller.abort();
          }
        };
        const onAbort = () => {
          releaseSubscriber();
          reject(new AudioCacheError({ kind: 'cancelled', message: 'Audio download cancelled' }));
        };
        callerSignal.addEventListener('abort', onAbort, { once: true });
        flight.promise.then(
          (value) => {
            releaseSubscriber();
            resolve(value);
          },
          (error) => {
            releaseSubscriber();
            reject(error);
          },
        );
      });
    };

    const existingFlight = inFlightDownloads.get(key);
    // Switching cards cancels speculative warmup just as playback can request the
    // same URL. Never attach a foreground listener to an already aborted flight.
    if (existingFlight && !existingFlight.controller.signal.aborted) {
      return awaitFlight(existingFlight);
    }

    // Reuse local bytes or a shared download during Retry-After, but do not
    // let the next flashcard or TOEIC queue issue more media requests.
    const cooldown = sharedRateLimitTracker.getRemainingCooldownMs('media');
    if (cooldown > 0) {
      throw new AudioCacheError({
        kind: 'rateLimited', status: 429, retryAfterSeconds: Math.ceil(cooldown / 1000),
      });
    }
    const partNonce = ++partNonceSeq;
    const flightController = new AbortController();
    const downloadPromise = performDownload(
      normalizedUrl,
      key,
      auth,
      requestOptions.ttlMs,
      expiresAtMs,
      partNonce,
      requestOptions.downloadTimeoutMs,
      flightController.signal,
    );
    const flight: InFlightDownload = {
      promise: downloadPromise,
      controller: flightController,
      subscribers: 0,
    };
    inFlightDownloads.set(key, flight);
    const cleanupFlight = () => {
      if (inFlightDownloads.get(key) === flight) {
        inFlightDownloads.delete(key);
      }
    };
    void downloadPromise.then(cleanupFlight, cleanupFlight);

    return awaitFlight(flight);
  }

  async function purgeAudioCache(): Promise<void> {
    generation += 1;
    for (const flight of inFlightDownloads.values()) {
      flight.controller.abort();
    }
    inFlightDownloads.clear();
    await serializeMetadata(async () => {
      clearTimeout(expiryTimer);
      nextExpiry = Infinity;
      loadedIndex = createEmptyIndex();
      await getDriver().purgeCacheDir();
    });
  }

  async function getCacheStats(): Promise<AudioCacheStats> {
    return serializeMetadata(async () => {
      const index = await loadIndexUnsafe();
      const entries = Object.values(index.entries);
      return {
        entryCount: entries.length,
        totalBytes: entries.reduce((sum, entry) => sum + entry.sizeBytes, 0),
      };
    });
  }

  return {
    computeCacheKey,
    getCachedAudioUri,
    purgeAudioCache,
    getCacheStats,
  };
}

const defaultAudioCache = createAudioCache();

export const getCachedAudioUri = defaultAudioCache.getCachedAudioUri;
export const purgeAudioCache = defaultAudioCache.purgeAudioCache;
export const getAudioCacheStats = defaultAudioCache.getCacheStats;
export const computeAudioCacheKey = defaultAudioCache.computeCacheKey;

registerPurgeHandler('audio-cache', purgeAudioCache);
