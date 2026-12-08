import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateIdempotencyKey } from '@/api/client';
import { registerPurgeHandler } from '@/api/purge-registry';
import { FLASHCARD_RATINGS } from './flashcard-types';
import {
  DueReviewCoordinator,
  DueReviewRecoveryError,
  type PendingDueReview,
} from './due-review-coordinator';

const PREFIX = 'lyreo.due-review.v1:';
const coordinators = new Map<string, DueReviewCoordinator>();
let generation = 0;
let writes: Promise<unknown> = Promise.resolve();

function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const next = writes.then(fn, fn);
  writes = next.catch(() => undefined);
  return next;
}

export const normalizeDueBackend = (url: string) => url.replace(/\/+$/, '');

export function getDueReviewCoordinator(learnerId: string, baseUrl: string): DueReviewCoordinator {
  const backend = normalizeDueBackend(baseUrl);
  const scope = `${encodeURIComponent(backend)}:${encodeURIComponent(learnerId)}`;
  const existing = coordinators.get(scope);
  if (existing) return existing;

  const storageKey = PREFIX + scope;
  const epoch = generation;
  const assertActive = () => {
    if (generation !== epoch) throw new DueReviewRecoveryError('Session ended');
  };

  const coordinator = new DueReviewCoordinator(
    learnerId,
    backend,
    {
      read: () =>
        serialize(async () => {
          assertActive();
          const raw = await AsyncStorage.getItem(storageKey);
          if (!raw) return null;
          let value: PendingDueReview;
          try {
            value = JSON.parse(raw) as PendingDueReview;
          } catch {
            throw new DueReviewRecoveryError('Unreadable pending due review');
          }
          if (!validPendingDueReview(value, learnerId, backend)) {
            throw new DueReviewRecoveryError('Invalid pending due review');
          }
          return value;
        }),
      write: (value) =>
        serialize(async () => {
          assertActive();
          await AsyncStorage.setItem(storageKey, JSON.stringify(value));
        }),
      remove: () =>
        serialize(async () => {
          assertActive();
          await AsyncStorage.removeItem(storageKey);
        }),
    },
    generateIdempotencyKey,
  );
  coordinators.set(scope, coordinator);
  return coordinator;
}

export function validPendingDueReview(
  value: PendingDueReview,
  learnerId: string,
  backend: string,
): boolean {
  if (!value || value.version !== 1 || value.learnerId !== learnerId || value.backend !== backend) return false;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (![value.cardId, value.key].every((id) => typeof id === 'string' && uuid.test(id))) return false;
  if (
    !FLASHCARD_RATINGS.includes(value.rating) ||
    !Number.isSafeInteger(value.expectedReviewCount) ||
    value.expectedReviewCount < 0 ||
    !Number.isFinite(value.createdAt)
  ) {
    return false;
  }
  if (value.retryAt !== undefined && !Number.isFinite(value.retryAt)) return false;
  if (value.blocked && !['STALE_REVISION', 'IDEMPOTENCY_CONFLICT', 'REJECTED'].includes(value.blocked)) return false;
  if (
    value.receipt &&
    (value.receipt.cardId !== value.cardId || value.receipt.reviewCount !== value.expectedReviewCount + 1)
  ) {
    return false;
  }
  return true;
}

registerPurgeHandler('vocabulary-due-reviews', () => {
  generation += 1;
  for (const coordinator of coordinators.values()) coordinator.invalidate();
  coordinators.clear();
  return serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length) await AsyncStorage.multiRemove(keys);
  });
});
