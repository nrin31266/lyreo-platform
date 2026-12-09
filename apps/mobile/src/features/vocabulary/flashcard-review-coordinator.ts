import type { FlashcardItem, FlashcardRating, FlashcardReview } from './flashcard-types';

/** Only review identity is durable. Never persist auth headers, tokens or learning content. */
export type PendingReview = {
  version: 1; learnerId: string; backend: string; key: string; entryId: string; unitId: string; packId: string;
  rating: FlashcardRating; expectedReviewCount: number; createdAt: number; mastered?: boolean;
  retryAt?: number; blocked?: 'STALE_REVISION' | 'IDEMPOTENCY_CONFLICT' | 'REJECTED'; receipt?: FlashcardReview;
};
export type ReviewStorage = { read(): Promise<PendingReview | null>; write(value: PendingReview): Promise<void>; remove(): Promise<void> };
type Send = (intent: PendingReview, signal: AbortSignal) => Promise<FlashcardReview>;
export class ReviewBusyError extends Error {}
export class ReviewRecoveryError extends Error {}

/** One coordinator per learner/backend. The lock is taken synchronously, before any await. */
export class FlashcardReviewCoordinator {
  private busy = false;
  private epoch = 0;
  private controller: AbortController | null = null;
  constructor(readonly learnerId: string, readonly backend: string, private storage: ReviewStorage, private key: () => string, private now = Date.now) {}
  restore() { return this.storage.read(); }
  invalidate() { this.epoch += 1; this.controller?.abort(); }
  submit(item: FlashcardItem, packId: string, rating: FlashcardRating, send: Send, mastered?: boolean) {
    return this.exclusive(async epoch => {
      if (await this.storage.read()) throw new ReviewRecoveryError('Resolve the previous review first');
      this.assertActive(epoch);
      const intent: PendingReview = {
        version: 1, learnerId: this.learnerId, backend: this.backend, key: this.key(),
        entryId: item.entryId, unitId: item.unitId, packId, rating, expectedReviewCount: item.reviewCount, createdAt: this.now(),
        ...(mastered ? { mastered: true } : {}),
      };
      await this.storage.write(intent); // Fail closed: no network request without a durable key.
      return this.send(intent, send, epoch);
    });
  }
  retry(send: Send) {
    return this.exclusive(async epoch => {
      const intent = await this.storage.read();
      if (!intent || intent.learnerId !== this.learnerId || intent.backend !== this.backend) throw new ReviewRecoveryError('No matching review');
      if (intent.receipt) return intent;
      if (intent.blocked || (intent.retryAt ?? 0) > this.now()) throw new ReviewRecoveryError('Review needs explicit recovery');
      return this.send(intent, send, epoch);
    });
  }
  /** Acknowledge a receipt or a known rejection; an uncertain result is never discardable. */
  acknowledge(key: string) {
    return this.exclusive(async epoch => {
      const current = await this.storage.read();
      this.assertActive(epoch);
      if (current?.key === key && (current.receipt || current.blocked)) await this.storage.remove();
    });
  }
  private exclusive<T>(work: (epoch: number) => Promise<T>): Promise<T> {
    if (this.busy) return Promise.reject(new ReviewBusyError());
    this.busy = true;
    return work(this.epoch).finally(() => { this.busy = false; });
  }
  private assertActive(epoch: number) { if (epoch !== this.epoch) throw new ReviewRecoveryError('Session ended'); }
  private async send(intent: PendingReview, send: Send, epoch: number): Promise<PendingReview> {
    this.assertActive(epoch);
    this.controller = new AbortController();
    try {
      const receipt = await send(intent, this.controller.signal);
      this.assertActive(epoch);
      if (receipt.entryId !== intent.entryId || receipt.unitId !== intent.unitId || receipt.packId !== intent.packId || receipt.reviewCount !== intent.expectedReviewCount + 1) throw new ReviewRecoveryError('Invalid review receipt');
      const confirmed = { ...intent, receipt };
      await this.storage.write(confirmed);
      this.assertActive(epoch);
      return confirmed;
    } catch (error) {
      this.assertActive(epoch);
      const failure = error as { status?: number; code?: string; retryAfterSeconds?: number };
      const blocked = failure.status === 409 ? failure.code === 'STALE_REVISION' ? 'STALE_REVISION' : 'IDEMPOTENCY_CONFLICT'
        : failure.status === 400 || failure.status === 404 || failure.status === 422 ? 'REJECTED' : undefined;
      if (blocked || failure.status === 429) {
        await this.storage.write({ ...intent, blocked, retryAt: failure.status === 429 ? this.now() + Math.max(1, failure.retryAfterSeconds ?? 1) * 1000 : undefined });
      }
      throw error;
    } finally { this.controller = null; }
  }
}
