import type { QueryClient } from '@tanstack/react-query';
import { sessionEvents, type SessionEndReason } from '@/auth/session-events';
import {
  cancelRegisteredRevisionQueues,
  runRegisteredPurgeHandlers,
} from './purge-registry';
import { getActiveQueryClient } from './query-client';
import { clearRateLimitCooldowns } from './rate-limit';

const inFlightControllers = new Set<AbortController>();
let purgeQueue: Promise<void> = Promise.resolve();

export function trackInFlightController(controller: AbortController): () => void {
  inFlightControllers.add(controller);
  return () => {
    inFlightControllers.delete(controller);
  };
}

export function getInFlightControllerCount(): number {
  return inFlightControllers.size;
}

export function abortAllInFlightRequests(): void {
  const controllers = [...inFlightControllers];
  inFlightControllers.clear();
  for (const controller of controllers) {
    try {
      if (!controller.signal.aborted) {
        controller.abort();
      }
    } catch {
      // Keep aborting remaining controllers.
    }
  }
}

export type FullPurgeOptions = {
  reason: SessionEndReason;
  emitEvent?: boolean;
  invalidateSession?: () => Promise<void> | void;
  queryClient?: QueryClient | null;
  clearRateLimits?: () => void;
  clearImageCache?: () => Promise<void> | void;
};

async function clearExpoImageCache(): Promise<void> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoImage = require('expo-image') as {
      Image?: {
        clearMemoryCache?: () => Promise<boolean | void> | void;
        clearDiskCache?: () => Promise<boolean | void> | void;
      };
    };
    await Promise.allSettled([
      Promise.resolve().then(() => expoImage?.Image?.clearMemoryCache?.()),
      Promise.resolve().then(() => expoImage?.Image?.clearDiskCache?.()),
    ]);
  } catch {
    // Safe no-op in Node tests where expo-image native module is absent.
  }
}

async function executeFullPurgePipeline(options: FullPurgeOptions): Promise<void> {
  // 1. Abort tracked in-flight AbortControllers & cancel revision queues.
  abortAllInFlightRequests();
  cancelRegisteredRevisionQueues();

  // 2. Invalidate persisted & in-memory session material.
  if (options.invalidateSession) {
    await Promise.resolve(options.invalidateSession()).catch(() => undefined);
  }

  // 3. Cancel & clear React Query cache.
  const queryClient = options.queryClient === undefined
    ? getActiveQueryClient()
    : options.queryClient;
  if (queryClient) {
    await queryClient.cancelQueries().catch(() => undefined);
    queryClient.clear();
  }

  // 4. Run registered purge handlers + clear expo-image memory & disk caches.
  await runRegisteredPurgeHandlers();
  if (options.clearImageCache) {
    await Promise.resolve(options.clearImageCache()).catch(() => undefined);
  } else {
    await clearExpoImageCache();
  }

  // 5. Clear rate-limit cooldown map.
  options.clearRateLimits?.();
  clearRateLimitCooldowns();

  // 6. Emit SessionEndReason via sessionEvents unless already triggered by a session event.
  if (options.emitEvent !== false) {
    sessionEvents.emitSessionEnded(options.reason);
  }
}

export function runFullPurgePipeline(options: FullPurgeOptions): Promise<void> {
  const next = purgeQueue.then(() => executeFullPurgePipeline(options));
  purgeQueue = next.catch(() => undefined);
  return next;
}
