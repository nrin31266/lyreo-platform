import { HttpError } from './client';

type WriteContext = { signal: AbortSignal; revision: number; idempotencyKey: string };
type Options<Draft, Result> = {
  signal: AbortSignal;
  send: (draft: Draft, context: WriteContext) => Promise<Result>;
  initialRevision?: number;
  extractRevision?: (result: Result) => number;
};

/**
 * One queue per session and resource, for complete JSON snapshots only.
 * A send must be an absolute PUT or support keyed replay. Never enqueue
 * incremental events here: pending snapshots coalesce to the latest edit.
 */
export function createRevisionQueue<Draft, Result = { revision: number }>(options: Options<Draft, Result>) {
  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, options.signal]);
  let revision = options.initialRevision ?? 0;
  let active: { body: string; idempotencyKey: string } | undefined;
  let pending: string | undefined;
  let running: Promise<Result> | undefined;
  let rejectCurrent: ((reason: unknown) => void) | undefined;
  let cooldown: HttpError | undefined;
  let conflict: HttpError | undefined;

  function activate(body: string) {
    active = { body, idempotencyKey: crypto.randomUUID() };
    pending = undefined;
  }

  function clear() {
    active = undefined;
    pending = undefined;
  }

  signal.addEventListener('abort', () => {
    clear();
    cooldown = undefined;
    conflict = undefined;
    rejectCurrent?.(signal.reason);
    running = undefined;
    rejectCurrent = undefined;
  }, { once: true });

  async function drain(resolve: (value: Result) => void, reject: (error: unknown) => void) {
    try {
      while (active) {
        const { body, idempotencyKey } = active;
        const result = await options.send(JSON.parse(body), { signal, revision, idempotencyKey });
        signal.throwIfAborted();
        if (options.initialRevision !== undefined) {
          const next = options.extractRevision
            ? options.extractRevision(result)
            : (result as { revision: number }).revision;
          if (!Number.isSafeInteger(next) || next < revision) throw new Error('Invalid saved revision');
          revision = next;
        }
        if (pending === undefined) {
          clear();
          resolve(result);
          return;
        }
        activate(pending);
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof HttpError && [0, 408, 429, 500, 502, 503, 504].includes(error.status)) {
        cooldown = error;
        // An absolute PUT can skip the superseded snapshot. A versioned write
        // must recover its receipt first so the following edit uses the right revision.
        if (pending !== undefined && options.initialRevision === undefined) {
          activate(pending);
        }
      } else {
        clear();
        // A stale draft must be reconciled with a fresh GET before starting a new queue.
        if (error instanceof HttpError && error.status === 409 && options.initialRevision !== undefined) {
          conflict = error;
        }
      }
      reject(error);
    } finally {
      running = undefined;
      rejectCurrent = undefined;
    }
  }

  function flush(): Promise<Result> {
    if (signal.aborted) return Promise.reject(signal.reason);
    if (running) return running;
    if (!active) return Promise.reject(conflict ?? new Error('No draft to retry'));
    if (cooldown?.retryAt && cooldown.retryAt > Date.now()) return Promise.reject(cooldown);
    cooldown = undefined;
    // Publish the shared promise before send can synchronously throw or cancel.
    const promise = new Promise<Result>((resolve, reject) => {
      rejectCurrent = reject;
      queueMicrotask(() => void drain(resolve, reject));
    });
    running = promise;
    return promise;
  }

  return {
    enqueue(draft: Draft): Promise<Result> {
      if (signal.aborted) return Promise.reject(signal.reason);
      if (conflict) return Promise.reject(conflict);
      const body = JSON.stringify(draft);
      if (!active || (!running && options.initialRevision === undefined && body !== active.body)) {
        activate(body);
      } else {
        pending = body === active.body ? undefined : body;
      }
      return flush();
    },
    retry: flush,
    canRetry: () => !!active && !running && !signal.aborted,
    cancel: () => controller.abort(),
  };
}
