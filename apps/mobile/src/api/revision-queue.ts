import { ApiError, apiErrorFromRequestFailure } from './errors';
import { registerRevisionQueueCancel } from './purge-registry';

export type RevisionQueueOptions<TPayload, TResult> = {
  initialRevision: number;
  debounceMs?: number;
  send: (payload: TPayload, revision: number, signal: AbortSignal) => Promise<TResult>;
  transformPayload?: (draft: TPayload) => TPayload | null | undefined;
  extractRevision?: (result: TResult) => number | undefined;
  onRevisionAdvanced?: (revision: number, result: TResult) => void;
  onStaleRevision?: (error: ApiError) => Promise<number | void> | number | void;
  onStateConflict?: (error: ApiError) => void;
  onError?: (error: unknown) => void;
  purgeKey?: string;
};

export type RevisionFlushResult<TResult> = {
  revision: number;
  lastResult?: TResult;
};

export type RevisionQueue<TPayload, TResult> = {
  enqueue: (draft: TPayload) => void;
  flush: () => Promise<RevisionFlushResult<TResult>>;
  cancel: () => void;
  dispose: () => void;
  getRevision: () => number;
  setRevision: (revision: number) => void;
  isPending: () => boolean;
  isInFlight: () => boolean;
};

const NON_RETRYABLE_CONFLICT_CODES = new Set(['STATE_CONFLICT', 'SESSION_EXPIRED']);

let queueInstanceCounter = 0;

export function createRevisionQueue<TPayload, TResult = { revision: number }>(
  options: RevisionQueueOptions<TPayload, TResult>,
): RevisionQueue<TPayload, TResult> {
  const debounceMs = options.debounceMs ?? 600;
  const purgeKey = options.purgeKey ?? `revision-queue-${++queueInstanceCounter}`;

  let currentRevision = options.initialRevision;
  let pendingDraft: TPayload | undefined;
  let hasPending = false;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;
  let loopPromise: Promise<void> | null = null;
  let activeController: AbortController | null = null;
  let lastResult: TResult | undefined;
  let disposed = false;

  type FlushWaiter = {
    resolve: (result: RevisionFlushResult<TResult>) => void;
    reject: (error: unknown) => void;
  };
  const flushWaiters = new Set<FlushWaiter>();

  function clearDebounce(): void {
    if (debounceTimer !== undefined) {
      clearTimeout(debounceTimer);
      debounceTimer = undefined;
    }
  }

  function resolveFlushWaiters(): void {
    if (flushWaiters.size === 0) return;
    const waiters = [...flushWaiters];
    flushWaiters.clear();
    const snapshot: RevisionFlushResult<TResult> = {
      revision: currentRevision,
      lastResult,
    };
    for (const waiter of waiters) {
      waiter.resolve(snapshot);
    }
  }

  function rejectFlushWaiters(error: unknown): void {
    if (flushWaiters.size === 0) return;
    const waiters = [...flushWaiters];
    flushWaiters.clear();
    for (const waiter of waiters) {
      waiter.reject(error);
    }
  }

  async function sendOneDraft(initialDraft: TPayload): Promise<void> {
    let draftToSend = initialDraft;
    let staleRetried = false;

    while (!disposed) {
      const payload = options.transformPayload
        ? options.transformPayload(draftToSend)
        : draftToSend;

      if (payload === null || payload === undefined) {
        return;
      }

      const controller = new AbortController();
      activeController = controller;
      const sentRevision = currentRevision;

      try {
        const result = await options.send(payload, sentRevision, controller.signal);
        lastResult = result;
        const nextRevision = extractRevision(result, options.extractRevision);
        if (typeof nextRevision === 'number' && Number.isFinite(nextRevision)) {
          currentRevision = nextRevision;
          options.onRevisionAdvanced?.(currentRevision, result);
        }
        return;
      } catch (error) {
        if (disposed || controller.signal.aborted) {
          throw createCancelledError(error);
        }

        if (error instanceof ApiError && error.status === 409) {
          if (error.code && NON_RETRYABLE_CONFLICT_CODES.has(error.code)) {
            hasPending = false;
            pendingDraft = undefined;
            clearDebounce();
            options.onStateConflict?.(error);
            throw error;
          }

          if (error.code === 'STALE_REVISION') {
            const recovered = await options.onStaleRevision?.(error);
            if (typeof recovered === 'number' && Number.isFinite(recovered)) {
              currentRevision = recovered;
            }
            const revisionChanged = currentRevision !== sentRevision;
            if (!staleRetried && revisionChanged && !disposed) {
              staleRetried = true;
              if (hasPending) {
                draftToSend = pendingDraft as TPayload;
                hasPending = false;
                pendingDraft = undefined;
              }
              continue;
            }
            throw error;
          }
        }

        throw error;
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
      }
    }
  }

  async function runLoop(): Promise<void> {
    try {
      while (hasPending && !disposed) {
        const draft = pendingDraft as TPayload;
        hasPending = false;
        pendingDraft = undefined;
        await sendOneDraft(draft);
      }
      resolveFlushWaiters();
    } catch (error) {
      options.onError?.(error);
      rejectFlushWaiters(error);
    } finally {
      loopPromise = null;
    }
  }

  function kick(): void {
    if (disposed || loopPromise || !hasPending) return;
    loopPromise = runLoop();
  }

  function cancel(): void {
    clearDebounce();
    hasPending = false;
    pendingDraft = undefined;
    if (activeController && !activeController.signal.aborted) {
      activeController.abort();
    }
    activeController = null;
    rejectFlushWaiters(createCancelledError());
  }

  const unregisterPurge = registerRevisionQueueCancel(purgeKey, cancel);

  return {
    enqueue(draft: TPayload): void {
      if (disposed) return;
      pendingDraft = draft;
      hasPending = true;
      clearDebounce();
      if (debounceMs <= 0) {
        kick();
        return;
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined;
        kick();
      }, debounceMs);
    },

    flush(): Promise<RevisionFlushResult<TResult>> {
      clearDebounce();
      if (disposed) {
        return Promise.reject(createCancelledError());
      }
      if (!loopPromise && !hasPending) {
        return Promise.resolve({ revision: currentRevision, lastResult });
      }
      return new Promise<RevisionFlushResult<TResult>>((resolve, reject) => {
        flushWaiters.add({ resolve, reject });
        kick();
      });
    },

    cancel,

    dispose(): void {
      disposed = true;
      unregisterPurge();
      cancel();
    },

    getRevision(): number {
      return currentRevision;
    },

    setRevision(revision: number): void {
      currentRevision = revision;
    },

    isPending(): boolean {
      return hasPending;
    },

    isInFlight(): boolean {
      return loopPromise !== null;
    },
  };
}

function extractRevision<TResult>(
  result: TResult,
  customExtractor?: (result: TResult) => number | undefined,
): number | undefined {
  if (customExtractor) return customExtractor(result);
  if (typeof result === 'number') return result;
  if (typeof result === 'object' && result !== null) {
    const record = result as Record<string, unknown>;
    if (typeof record.revision === 'number' && Number.isFinite(record.revision)) {
      return record.revision;
    }
    if (typeof record.currentRevision === 'number' && Number.isFinite(record.currentRevision)) {
      return record.currentRevision;
    }
  }
  return undefined;
}

function createCancelledError(cause?: unknown): ApiError {
  if (cause instanceof ApiError) return cause;
  return new ApiError({
    kind: 'aborted',
    detail: 'Revision queue cancelled',
    cause,
  });
}
