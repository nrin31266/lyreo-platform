import { useEffect, useRef, useState } from 'react';
import type { PlaybackController } from './types';

export type UsePlaybackPositionOptions = {
  /**
   * Minimum position delta (ms) before triggering a leaf state update.
   * Jumps backward or seeks always update immediately.
   */
  minDeltaMs?: number;
};

/**
 * Subscribes a leaf component (waveform, time label) to live playback position
 * without forcing root study screens to re-render on every native audio tick.
 */
export function usePlaybackPosition(
  controller: PlaybackController | null | undefined,
  options: UsePlaybackPositionOptions = {},
): number {
  const { minDeltaMs = 80 } = options;
  const subscribe = controller?.subscribePosition;
  const getPositionMs = controller?.getPositionMs;
  const fallbackPos = controller?.positionMs ?? 0;
  const fallbackPosRef = useRef(fallbackPos);
  fallbackPosRef.current = fallbackPos;

  const [subscribedPos, setSubscribedPos] = useState<number>(() =>
    getPositionMs ? getPositionMs() : fallbackPos,
  );

  useEffect(() => {
    if (!subscribe) return;
    const initial = getPositionMs ? getPositionMs() : fallbackPosRef.current;
    setSubscribedPos(initial);
    return subscribe((nextPos) => {
      setSubscribedPos((prev) => {
        if (nextPos === 0 && prev !== 0) return 0;
        if (nextPos < prev) return nextPos;
        if (Math.abs(nextPos - prev) >= minDeltaMs) return nextPos;
        return prev;
      });
    });
  }, [getPositionMs, minDeltaMs, subscribe]);

  return subscribe ? subscribedPos : fallbackPos;
}
