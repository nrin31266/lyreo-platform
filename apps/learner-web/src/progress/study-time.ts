import { useEffect } from 'react';
import type { ApiClient } from '@/api/client';

const storagePrefix = 'lyreo:learner-study-time:v1:';

/** Only routes where a learner is actively practising contribute study time. */
export function isStudyRoute(pathname: string) {
  return /^\/(?:grammar(?:\/|$)|toeic(?:\/|$)|vocabulary(?:\/practice)?$|lessons\/[^/]+\/activities(?:\/|$))/.test(pathname);
}

function key(owner: string) {
  return `${storagePrefix}${owner}`;
}

type Pending = { seconds: number; idempotencyKey?: string };

function readPending(owner: string): Pending {
  try {
    const value = JSON.parse(localStorage.getItem(key(owner)) ?? '{}') as Partial<Pending>;
    const seconds = typeof value.seconds === 'number' && Number.isSafeInteger(value.seconds) && value.seconds > 0
      ? value.seconds : 0;
    return { seconds, idempotencyKey: value.idempotencyKey };
  } catch {
    return { seconds: 0 };
  }
}

function savePending(owner: string, pending: Pending) {
  try {
    if (pending.seconds > 0) localStorage.setItem(key(owner), JSON.stringify(pending));
    else localStorage.removeItem(key(owner));
  } catch {
    // Local metrics are best effort and never block a learning action.
  }
}

function idempotencyKey() {
  return typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
}

/** Tracks foreground time and sends bounded, idempotent batches to Core. */
export function useStudyTimeTracker(api: ApiClient | null, owner: string | null, enabled: boolean) {
  useEffect(() => {
    if (!api || !owner || !enabled) return;
    let last = Date.now();
    let visible = document.visibilityState === 'visible';
    let pending = readPending(owner);
    let queue = Promise.resolve();

    const saveElapsed = () => {
      if (!visible) return;
      const now = Date.now();
      const seconds = Math.floor(Math.max(0, now - last) / 1000);
      if (seconds > 0) {
        pending.seconds += seconds;
        last += seconds * 1000;
        savePending(owner, pending);
      }
    };
    const flush = () => {
      saveElapsed();
      queue = queue.then(async () => {
        while (pending.seconds > 0) {
          pending.idempotencyKey ??= idempotencyKey();
          const deltaSeconds = Math.min(300, pending.seconds);
          try {
            await api.request('/api/v1/analytics/study-time', {
              method: 'POST',
              idempotencyKey: pending.idempotencyKey,
              body: JSON.stringify({ deltaSeconds }),
            });
          } catch {
            savePending(owner, pending);
            return;
          }
          pending.seconds -= deltaSeconds;
          delete pending.idempotencyKey;
          savePending(owner, pending);
        }
      }).catch(() => savePending(owner, pending));
      return queue;
    };
    const pause = () => { saveElapsed(); visible = false; void flush(); };
    const resume = () => { visible = document.visibilityState === 'visible'; last = Date.now(); };
    const onVisibility = () => document.visibilityState === 'hidden' ? pause() : resume();
    const onFocus = () => { if (document.visibilityState === 'visible') resume(); };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', pause);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', flush);
    return () => {
      saveElapsed();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', pause);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pagehide', flush);
      void flush();
    };
  }, [api, enabled, owner]);
}
