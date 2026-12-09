import type { FlashcardRating } from './flashcard-types';
import type { CardReviewResponse, DueCard } from './collections-types';

export type PendingDueReview = {
  version: 1;
  learnerId: string;
  backend: string;
  key: string;
  cardId: string;
  rating: FlashcardRating;
  expectedReviewCount: number;
  mastered?: boolean;
  createdAt: number;
  retryAt?: number;
  blocked?: 'STALE_REVISION' | 'IDEMPOTENCY_CONFLICT' | 'REJECTED';
  receipt?: CardReviewResponse;
};

export type DueReviewStorage = {
  read(): Promise<PendingDueReview | null>;
  write(value: PendingDueReview): Promise<void>;
  remove(): Promise<void>;
};

type SendDueReview = (intent: PendingDueReview, signal: AbortSignal) => Promise<CardReviewResponse>;

export class DueReviewBusyError extends Error {}
export class DueReviewRecoveryError extends Error {}

export class DueReviewCoordinator {
  private busy = false;
  private epoch = 0;
  private controller: AbortController | null = null;

  constructor(
    readonly learnerId: string,
    readonly backend: string,
    private storage: DueReviewStorage,
    private key: () => string,
    private now = Date.now,
  ) {}

  restore() {
    return this.storage.read();
  }

  invalidate() {
    this.epoch += 1;
    this.controller?.abort();
  }

  submit(card: Pick<DueCard, 'id' | 'reviewCount'>, rating: FlashcardRating, send: SendDueReview, mastered?: boolean) {
    return this.exclusive(async (epoch) => {
      if (await this.storage.read()) throw new DueReviewRecoveryError('Resolve the previous review first');
      this.assertActive(epoch);
      const intent: PendingDueReview = {
        version: 1,
        learnerId: this.learnerId,
        backend: this.backend,
        key: this.key(),
        cardId: card.id,
        rating,
        expectedReviewCount: card.reviewCount,
        ...(mastered ? { mastered: true } : {}),
        createdAt: this.now(),
      };
      await this.storage.write(intent);
      return this.send(intent, send, epoch);
    });
  }

  retry(send: SendDueReview) {
    return this.exclusive(async (epoch) => {
      const intent = await this.storage.read();
      if (!intent || intent.learnerId !== this.learnerId || intent.backend !== this.backend) {
        throw new DueReviewRecoveryError('No matching due review');
      }
      if (intent.receipt) return intent;
      if (intent.blocked || (intent.retryAt ?? 0) > this.now()) {
        throw new DueReviewRecoveryError('Review needs explicit recovery');
      }
      return this.send(intent, send, epoch);
    });
  }

  acknowledge(key: string) {
    return this.exclusive(async (epoch) => {
      const current = await this.storage.read();
      this.assertActive(epoch);
      if (current?.key === key && (current.receipt || current.blocked)) {
        await this.storage.remove();
      }
    });
  }

  private exclusive<T>(work: (epoch: number) => Promise<T>): Promise<T> {
    if (this.busy) return Promise.reject(new DueReviewBusyError());
    this.busy = true;
    return work(this.epoch).finally(() => {
      this.busy = false;
    });
  }

  private assertActive(epoch: number) {
    if (epoch !== this.epoch) throw new DueReviewRecoveryError('Session ended');
  }

  private async send(intent: PendingDueReview, send: SendDueReview, epoch: number): Promise<PendingDueReview> {
    this.assertActive(epoch);
    this.controller = new AbortController();
    try {
      const receipt = await send(intent, this.controller.signal);
      this.assertActive(epoch);
      if (receipt.cardId !== intent.cardId || receipt.reviewCount !== intent.expectedReviewCount + 1) {
        throw new DueReviewRecoveryError('Invalid due review receipt');
      }
      const confirmed = { ...intent, receipt };
      await this.storage.write(confirmed);
      this.assertActive(epoch);
      return confirmed;
    } catch (error) {
      this.assertActive(epoch);
      const failure = error as { status?: number; code?: string; retryAfterSeconds?: number };
      const blocked =
        failure.status === 409
          ? failure.code === 'STALE_REVISION'
            ? 'STALE_REVISION'
            : 'IDEMPOTENCY_CONFLICT'
          : failure.status === 400 || failure.status === 404 || failure.status === 422
            ? 'REJECTED'
            : undefined;
      if (blocked || failure.status === 429) {
        await this.storage.write({
          ...intent,
          blocked,
          retryAt:
            failure.status === 429
              ? this.now() + Math.max(1, failure.retryAfterSeconds ?? 1) * 1000
              : undefined,
        });
      }
      throw error;
    } finally {
      this.controller = null;
    }
  }
}
