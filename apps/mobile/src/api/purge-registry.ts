export type PurgeHandler = () => Promise<void> | void;

const handlers = new Map<string, PurgeHandler>();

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
