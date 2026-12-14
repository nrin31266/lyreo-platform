import { generateIdempotencyKey, type ApiClient } from '@/api/client';
import { registerPurgeHandler } from '@/api/purge-registry';
import { localMidnight, measuredMinutes, type PracticeDay } from './study-window';

// Loading the practice screen must not depend on a working native storage module.
// Resolve storage only inside the guarded asynchronous read, write and purge operations.
function storage() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('@react-native-async-storage/async-storage') as typeof import('@react-native-async-storage/async-storage');
  return mod.default ?? mod;
}

const prefix = 'lyreo:practice-time:v1:';
let generation = 0;
let queue = Promise.resolve();
let syncQueue = Promise.resolve();
const listeners = new Set<() => void>();
type PendingStudyTime = {
  ms: number;
  retry?: { idempotencyKey: string; deltaSeconds: number };
};
const pendingSync = new Map<string, PendingStudyTime>();

export function subscribePracticeTime(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function readDay(key: string, day: number): Promise<PracticeDay | null> {
  const raw = await storage().getItem(key);
  if (!raw) return null;
  try {
    const record = JSON.parse(raw);
    return measuredMinutes(record, day) === null ? null : record;
  } catch { return null; }
}

export async function readPracticeMinutes(owner: string, day: number) {
  const current = generation;
  await queue;
  const value = await readDay(prefix + owner, day).catch(() => null);
  return current === generation ? measuredMinutes(value, day) : null;
}

export async function flushPendingStudyTime(client: ApiClient | null | undefined, owner: string | undefined, force = false) {
  if (!client || !owner) return;
  const current = generation;
  syncQueue = syncQueue.then(async () => {
    while (current === generation) {
      const bucket = pendingSync.get(owner);
      if (!bucket) break;
      const wholeSeconds = Math.floor(bucket.ms / 1000);
      if (wholeSeconds < (force ? 1 : 15)) break;
      // More time may accrue after a lost response. Replay the exact original payload.
      bucket.retry ??= {
        idempotencyKey: generateIdempotencyKey(),
        deltaSeconds: Math.min(300, wholeSeconds),
      };
      const { idempotencyKey, deltaSeconds } = bucket.retry;
      try {
        await client.request('/api/v1/analytics/study-time', {
          method: 'POST',
          idempotencyKey,
          body: JSON.stringify({ deltaSeconds }),
        });
        if (current !== generation) break;
        const latest = pendingSync.get(owner);
        if (!latest) break;
        latest.ms = Math.max(0, latest.ms - deltaSeconds * 1000);
        delete latest.retry;
        if (latest.ms < 1000) {
          if (latest.ms === 0) pendingSync.delete(owner);
          break;
        }
      } catch {
        // Keep the same pending ms and idempotencyKey for safe retry on next flush.
        break;
      }
    }
  }).catch(() => undefined);
  await syncQueue;
}

// One rolling local day per account. Never store an answer, session ID or playback
// position. Queue the read-modify-write so fast route switches cannot lose a batch.
export function practiceWriter(owner: string, client?: ApiClient | null) {
  const current = generation;
  const key = prefix + owner;
  return (batch: PracticeDay) => {
    if (current !== generation) return;
    if (client && batch.ms > 0) {
      const existing = pendingSync.get(owner) ?? { ms: 0 };
      existing.ms += batch.ms;
      pendingSync.set(owner, existing);
      if (existing.ms >= 15_000) {
        void flushPendingStudyTime(client, owner, false);
      }
    }
    queue = queue.then(async () => {
      if (current !== generation) return;
      const saved = await readDay(key, batch.day);
      const ms = Math.min((saved?.ms ?? 0) + batch.ms, localMidnight(batch.day, 1) - batch.day);
      if (current !== generation) return;
      await storage().setItem(key, JSON.stringify({ day: batch.day, ms }));
      if (current === generation) listeners.forEach(listener => listener());
    }).catch(() => undefined); // Local metrics must never block an answer or session exit.
  };
}

registerPurgeHandler('practice-time', () => {
  generation += 1;
  pendingSync.clear();
  queue = queue.then(async () => {
    const keys = (await storage().getAllKeys()).filter(key => key.startsWith(prefix));
    if (keys.length) await storage().multiRemove(keys);
    listeners.forEach(listener => listener());
  }).catch(() => undefined);
  return queue;
});
