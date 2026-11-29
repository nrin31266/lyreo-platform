export type PurgeHandler = () => Promise<void> | void;
export type RevisionQueueCanceller = () => void;

const handlers = new Map<string, PurgeHandler>();
const revisionQueueCancellers = new Map<string, RevisionQueueCanceller>();

export function registerPurgeHandler(name: string, handler: PurgeHandler): () => void {
  handlers.set(name, handler);
  return () => {
    if (handlers.get(name) === handler) {
      handlers.delete(name);
    }
  };
}

export async function runRegisteredPurgeHandlers(): Promise<void> {
  const current = [...handlers.values()];
  await Promise.allSettled(current.map(fn => Promise.resolve().then(() => fn())));
}

export function registerRevisionQueueCancel(
  name: string,
  cancel: RevisionQueueCanceller,
): () => void {
  revisionQueueCancellers.set(name, cancel);
  return () => {
    if (revisionQueueCancellers.get(name) === cancel) {
      revisionQueueCancellers.delete(name);
    }
  };
}

export function cancelRegisteredRevisionQueues(): void {
  const current = [...revisionQueueCancellers.values()];
  for (const cancel of current) {
    try {
      cancel();
    } catch {
      // Keep remaining queues cancelling cleanly during purge.
    }
  }
}
