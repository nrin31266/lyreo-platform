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
const listeners = new Set<() => void>();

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

// One rolling local day per account. Never store an answer, session ID or playback
// position. Queue the read-modify-write so fast route switches cannot lose a batch.
export function practiceWriter(owner: string) {
  const current = generation;
  const key = prefix + owner;
  return (batch: PracticeDay) => {
    if (current !== generation) return;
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
  queue = queue.then(async () => {
    const keys = (await storage().getAllKeys()).filter(key => key.startsWith(prefix));
    if (keys.length) await storage().multiRemove(keys);
    listeners.forEach(listener => listener());
  }).catch(() => undefined);
  return queue;
});
