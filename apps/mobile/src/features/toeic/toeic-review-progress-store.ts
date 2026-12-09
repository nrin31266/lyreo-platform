import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPurgeHandler } from '@/api/purge-registry';
import { useCallback, useEffect, useRef, useState } from 'react';

const PREFIX = 'lyreo.toeic-review.v1:';
let pending: Promise<unknown> = Promise.resolve();
let generation = 0;

registerPurgeHandler('toeic-review-progress', async () => {
  generation += 1;
  pending = pending.catch(() => undefined).then(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
  await pending;
});

export function useToeicReviewProgress(baseUrl: string, learnerId: string, sessionId: string) {
  const key = PREFIX + [baseUrl, learnerId, sessionId].map(encodeURIComponent).join(':');
  const [ids, setIds] = useState<ReadonlySet<string>>(() => new Set());
  const [ready, setReady] = useState(false);
  const [autoTranscript, setAutoTranscript] = useState(false);
  const autoTranscriptRef = useRef(false);
  const ref = useRef(ids);
  const epoch = useRef(generation);
  useEffect(() => {
    let active = true;
    epoch.current = generation;
    setReady(false);
    void pending.catch(() => undefined).then(() => AsyncStorage.getItem(key)).then((raw) => {
      if (!active || epoch.current !== generation) return;
      const value: unknown = raw ? JSON.parse(raw) : [];
      const stored = value && typeof value === 'object' ? value as { ids?: unknown; autoTranscript?: unknown } : null;
      const ids = Array.isArray(value) ? value : stored?.ids;
      ref.current = new Set(Array.isArray(ids) ? ids.slice(0, 200).filter((id): id is string => typeof id === 'string') : []);
      autoTranscriptRef.current = stored?.autoTranscript === true;
      setIds(ref.current);
      setAutoTranscript(autoTranscriptRef.current);
    }).catch(() => {
      if (active && epoch.current === generation) {
        ref.current = new Set();
        autoTranscriptRef.current = false;
        setIds(ref.current);
        setAutoTranscript(false);
      }
    }).finally(() => { if (active && epoch.current === generation) setReady(true); });
    return () => { active = false; };
  }, [key]);

  const persist = useCallback(() => {
    const currentGeneration = epoch.current;
    const value = JSON.stringify({ ids: [...ref.current], autoTranscript: autoTranscriptRef.current });
    pending = pending.catch(() => undefined).then(async () => {
      if (currentGeneration === generation) await AsyncStorage.setItem(key, value);
    }).catch(() => undefined);
  }, [key]);

  const toggle = useCallback((id: string) => {
    if (!ready || epoch.current !== generation) return;
    const next = new Set(ref.current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    ref.current = next;
    setIds(next);
    persist();
  }, [persist, ready]);

  const toggleTranscript = useCallback(() => {
    if (!ready || epoch.current !== generation) return;
    autoTranscriptRef.current = !autoTranscriptRef.current;
    setAutoTranscript(autoTranscriptRef.current);
    persist();
  }, [persist, ready]);

  return { ids, ready, toggle, autoTranscript, toggleTranscript };
}
