import { registerPurgeHandler } from '@/api/purge-registry';
import type { PendingShadowingAttempt } from './shadowing-types';

const PENDING_STORAGE_KEY = '@lyreo/shadowing-pending-v1';

export type PendingStorageDriver = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

const memoryFallback = new Map<string, string>();

function resolveDefaultStorage(): PendingStorageDriver {
  try {
    // Lazy-load so Node logic tests (tsx --test) run cleanly without React Native runtime.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('@react-native-async-storage/async-storage') as {
      default?: PendingStorageDriver;
    } & Partial<PendingStorageDriver>;
    const candidate = mod.default ?? mod;
    if (
      typeof candidate?.getItem === 'function'
      && typeof candidate?.setItem === 'function'
      && typeof candidate?.removeItem === 'function'
    ) {
      return candidate as PendingStorageDriver;
    }
  } catch {
    // Fallback to in-memory storage in Node tests.
  }
  return {
    async getItem(key) {
      return memoryFallback.get(key) ?? null;
    },
    async setItem(key, value) {
      memoryFallback.set(key, value);
    },
    async removeItem(key) {
      memoryFallback.delete(key);
    },
  };
}

function sentenceKey(lessonId: string, activityId: string, sentenceId: string): string {
  return `${lessonId}:${activityId}:${sentenceId}`;
}

function pruneExpired(
  records: Record<string, PendingShadowingAttempt>,
  nowMs: number,
): Record<string, PendingShadowingAttempt> {
  const next: Record<string, PendingShadowingAttempt> = {};
  for (const [key, entry] of Object.entries(records)) {
    const expiresMs = Date.parse(entry.expiresAt);
    if (Number.isFinite(expiresMs) && expiresMs > nowMs) {
      next[key] = entry;
    }
  }
  return next;
}

export function createPendingAttemptStore(
  storage: PendingStorageDriver = resolveDefaultStorage(),
  now: () => number = () => Date.now(),
) {
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const next = queue.then(task, task);
    queue = next.catch(() => undefined);
    return next;
  }

  async function readAll(): Promise<Record<string, PendingShadowingAttempt>> {
    const raw = await storage.getItem(PENDING_STORAGE_KEY).catch(() => null);
    if (!raw) return {};
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        return {};
      }
      return pruneExpired(parsed as Record<string, PendingShadowingAttempt>, now());
    } catch {
      return {};
    }
  }

  async function writeAll(records: Record<string, PendingShadowingAttempt>): Promise<void> {
    const pruned = pruneExpired(records, now());
    if (Object.keys(pruned).length === 0) {
      await storage.removeItem(PENDING_STORAGE_KEY).catch(() => undefined);
      return;
    }
    await storage.setItem(PENDING_STORAGE_KEY, JSON.stringify(pruned)).catch(() => undefined);
  }

  return {
    get(
      lessonId: string,
      activityId: string,
      sentenceId: string,
    ): Promise<PendingShadowingAttempt | null> {
      return enqueue(async () => {
        const records = await readAll();
        const key = sentenceKey(lessonId, activityId, sentenceId);
        return records[key] ?? null;
      });
    },

    save(entry: PendingShadowingAttempt): Promise<void> {
      return enqueue(async () => {
        const records = await readAll();
        records[sentenceKey(entry.lessonId, entry.activityId, entry.sentenceId)] = entry;
        await writeAll(records);
      });
    },

    remove(lessonId: string, activityId: string, sentenceId: string): Promise<void> {
      return enqueue(async () => {
        const records = await readAll();
        delete records[sentenceKey(lessonId, activityId, sentenceId)];
        await writeAll(records);
      });
    },

    clearAll(): Promise<void> {
      return enqueue(async () => {
        await storage.removeItem(PENDING_STORAGE_KEY).catch(() => undefined);
      });
    },
  };
}

const defaultStore = createPendingAttemptStore();

export const getPendingShadowingAttempt = defaultStore.get;
export const savePendingShadowingAttempt = defaultStore.save;
export const removePendingShadowingAttempt = defaultStore.remove;
export const clearAllPendingShadowingAttempts = defaultStore.clearAll;

registerPurgeHandler('shadowing-pending-attempts', () => clearAllPendingShadowingAttempts());
