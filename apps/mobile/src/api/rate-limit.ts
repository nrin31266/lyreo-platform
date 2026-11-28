export type RateLimitBucket = 'media' | 'chat' | 'speech' | 'lesson' | 'general';

const DEFAULT_RETRY_AFTER_SECONDS = 60;

/**
 * Matches backend ApiRateLimitConfiguration.coarseScope(uri) exactly.
 */
export function detectRateLimitBucket(path: string): RateLimitBucket {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const pathname = normalized.split('?')[0].split('#')[0];

  if (
    pathname.includes('/media/')
    || pathname.endsWith('/audio')
    || pathname.endsWith('/cover')
    || pathname.endsWith('/badge')
    || pathname.endsWith('/avatar')
  ) {
    return 'media';
  }
  if (pathname.includes('/chat')) return 'chat';
  if (pathname.includes('/speech') || pathname.includes('/shadowing')) return 'speech';
  if (pathname.includes('/lessons')) return 'lesson';
  return 'general';
}

export class RateLimitTracker {
  private readonly cooldowns = new Map<RateLimitBucket, number>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  recordCooldown(bucket: RateLimitBucket, retryAfterSeconds?: number): number {
    const seconds = retryAfterSeconds !== undefined && Number.isFinite(retryAfterSeconds)
      ? Math.max(0, retryAfterSeconds)
      : DEFAULT_RETRY_AFTER_SECONDS;
    const until = this.now() + seconds * 1000;
    const previous = this.cooldowns.get(bucket) ?? 0;
    const effectiveUntil = Math.max(previous, until);
    this.cooldowns.set(bucket, effectiveUntil);
    return effectiveUntil;
  }

  getCooldownUntil(bucket: RateLimitBucket): number | undefined {
    const until = this.cooldowns.get(bucket);
    if (until === undefined) return undefined;
    if (until <= this.now()) {
      this.cooldowns.delete(bucket);
      return undefined;
    }
    return until;
  }

  getRemainingCooldownMs(bucket: RateLimitBucket): number {
    const until = this.getCooldownUntil(bucket);
    return until !== undefined ? Math.max(0, until - this.now()) : 0;
  }

  snapshot(): Partial<Record<RateLimitBucket, number>> {
    const result: Partial<Record<RateLimitBucket, number>> = {};
    for (const bucket of this.cooldowns.keys()) {
      const until = this.getCooldownUntil(bucket);
      if (until !== undefined) {
        result[bucket] = until;
      }
    }
    return result;
  }

  clear(): void {
    this.cooldowns.clear();
  }
}

export const sharedRateLimitTracker = new RateLimitTracker();

export function clearRateLimitCooldowns(): void {
  sharedRateLimitTracker.clear();
}
