import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPurgeHandler } from '@/api/purge-registry';

const PREFIX = 'lyreo.vocab-practice-draft.v1:';

export type PracticeDraftRecord = {
  version: 1;
  learnerId: string;
  backend: string;
  sessionId: string;
  answers: Record<string, string>;
  updatedAt: number;
};

let writes: Promise<unknown> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = writes.then(fn, fn);
  writes = next.catch(() => undefined);
  return next;
}

function buildKey(learnerId: string, backend: string, sessionId: string): string {
  const cleanBackend = backend.replace(/\/+$/, '');
  return `${PREFIX}${encodeURIComponent(cleanBackend)}:${encodeURIComponent(learnerId)}:${sessionId}`;
}

export function readPracticeDraft(
  learnerId: string,
  backend: string,
  sessionId: string,
): Promise<PracticeDraftRecord | null> {
  return serialize(async () => {
    const raw = await AsyncStorage.getItem(buildKey(learnerId, backend, sessionId));
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as PracticeDraftRecord;
      if (
        !parsed ||
        parsed.version !== 1 ||
        parsed.learnerId !== learnerId ||
        parsed.sessionId !== sessionId ||
        typeof parsed.answers !== 'object' ||
        parsed.answers === null
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });
}

export function writePracticeDraft(
  learnerId: string,
  backend: string,
  sessionId: string,
  answers: Record<string, string>,
): Promise<void> {
  return serialize(async () => {
    const record: PracticeDraftRecord = {
      version: 1,
      learnerId,
      backend: backend.replace(/\/+$/, ''),
      sessionId,
      answers,
      updatedAt: Date.now(),
    };
    await AsyncStorage.setItem(buildKey(learnerId, backend, sessionId), JSON.stringify(record));
  });
}

export function clearPracticeDraft(
  learnerId: string,
  backend: string,
  sessionId: string,
): Promise<void> {
  return serialize(async () => {
    await AsyncStorage.removeItem(buildKey(learnerId, backend, sessionId));
  });
}

registerPurgeHandler('vocabulary-practice-drafts', () =>
  serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  }),
);
