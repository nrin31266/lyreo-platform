import { useEffect, useMemo, useState } from 'react';
import { ApiError } from '@/api/errors';

export function useRetryCooldown(error: unknown, retryAt = 0): number {
  const errorDeadline = useMemo(() => {
    const delay = error instanceof ApiError && error.status !== 404 ? error.retryAfterSeconds ?? 0 : 0;
    return Number.isFinite(delay) && delay > 0 ? Date.now() + delay * 1000 : 0;
  }, [error]);
  const deadline = Math.max(errorDeadline, retryAt);
  const [seconds, setSeconds] = useState(() => secondsLeft(deadline));
  useEffect(() => {
    const initial = secondsLeft(deadline);
    setSeconds(initial);
    if (!initial) return;
    const timer = setInterval(() => {
      const remaining = secondsLeft(deadline);
      setSeconds(remaining);
      if (remaining === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  return seconds;
}

function secondsLeft(deadline: number) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}
