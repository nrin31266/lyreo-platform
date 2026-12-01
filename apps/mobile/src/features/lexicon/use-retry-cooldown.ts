import { useEffect, useState } from 'react';
import { ApiError } from '@/api/errors';

export function useRetryCooldown(error: unknown): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const delay = error instanceof ApiError && error.status !== 404 ? error.retryAfterSeconds ?? 0 : 0;
    if (!Number.isFinite(delay) || delay <= 0) {
      setSeconds(0);
      return;
    }
    const deadline = Date.now() + delay * 1000;
    setSeconds(Math.ceil(delay));
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [error]);
  return seconds;
}
