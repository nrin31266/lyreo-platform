export type SessionEndReason =
  | 'logout'
  | 'expired'
  | 'account_locked'
  | 'forbidden_role';

export type TokenRefreshFn = (failedAccessToken?: string) => Promise<string | null>;

type SessionEndedListener = (reason: SessionEndReason) => void;

const listeners = new Set<SessionEndedListener>();

export const sessionEvents = {
  emitSessionEnded(reason: SessionEndReason): void {
    for (const listener of listeners) {
      try {
        listener(reason);
      } catch {
        // Keep other listeners insulated if one throws.
      }
    }
  },
  onSessionEnded(listener: SessionEndedListener): () => void {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};
