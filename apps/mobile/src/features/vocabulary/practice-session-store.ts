import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ApiClient } from '@/api/client';
import { generateIdempotencyKey } from '@/api/client';
import { registerPurgeHandler } from '@/api/purge-registry';
import { createPracticeApi } from './practice-api';
import { PracticeRecoveryError, PracticeSessionCoordinator, validPracticeRecord } from './practice-session-coordinator';

const PREFIX = 'lyreo.vocabulary-practice.v1:';
const coordinators = new Map<string, PracticeSessionCoordinator>();
let generation = 0;
let writes: Promise<unknown> = Promise.resolve();
function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = writes.then(action, action);
  writes = next.catch(() => undefined);
  return next;
}
/** Stores a session pointer and at most one private command draft, never tokens or an entire deck. */
export function getPracticeCoordinator(learnerId: string, baseUrl: string, client: ApiClient) {
  const backend = baseUrl.replace(/\/+$/, '');
  const scope = `${encodeURIComponent(backend)}:${encodeURIComponent(learnerId)}`;
  const existing = coordinators.get(scope);
  if (existing) { existing.useApi(createPracticeApi(client)); return existing; }
  const storageKey = PREFIX + scope, epoch = generation;
  const active = () => { if (epoch !== generation) throw new PracticeRecoveryError('SESSION_ENDED'); };
  const coordinator = new PracticeSessionCoordinator(learnerId, backend, {
    read: () => serialize(async () => {
      active();
      const raw = await AsyncStorage.getItem(storageKey);
      active();
      if (raw === null) return null;
      if (raw.length > 32768) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
      let parsed: unknown;
      try { parsed = JSON.parse(raw); } catch { throw new PracticeRecoveryError('INVALID_PENDING_STORE'); }
      if (!validPracticeRecord(parsed, learnerId, backend)) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
      return parsed;
    }),
    write: record => serialize(async () => {
      active();
      if (!validPracticeRecord(record, learnerId, backend)) throw new PracticeRecoveryError('INVALID_PENDING_STORE');
      await AsyncStorage.setItem(storageKey, JSON.stringify(record));
      active();
    }),
  }, createPracticeApi(client), generateIdempotencyKey);
  coordinators.set(scope, coordinator);
  return coordinator;
}

registerPurgeHandler('vocabulary-practice-sessions', () => {
  generation += 1;
  for (const coordinator of coordinators.values()) coordinator.invalidate();
  coordinators.clear();
  return serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
});
