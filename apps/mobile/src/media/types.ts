export type LoopRange = {
  startMs: number;
  endMs: number;
};

export const PLAYBACK_RATE_MIN = 0.5;
export const PLAYBACK_RATE_MAX = 2.0;
export const PLAYBACK_RATE_PRESETS = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0] as const;

export type MediaErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'notFound'
  | 'rateLimited'
  | 'network'
  | 'playback'
  | 'youtube'
  | 'permissionDenied'
  | 'recordingTooLarge'
  | 'unknown';

export type MediaErrorInfo = {
  code: MediaErrorCode;
  message?: string;
  status?: number;
  retryAfterSeconds?: number;
  isLockedSession?: boolean;
};

export type PlaybackPositionListener = (positionMs: number) => void;

export type PlaybackController = {
  sourceKind?: 'audio' | 'youtube';
  isPlaying: boolean;
  isLoading: boolean;
  /** True while the underlying player (e.g. YouTube embed) is playing an inserted ad. */
  isAdPlaying?: boolean;
  hasEnded?: boolean;
  positionMs: number;
  durationMs: number;
  playbackRate: number;
  loopRange: LoopRange | null;
  error: MediaErrorInfo | null;
  play: (options?: { fromStart?: boolean }) => void | Promise<void>;
  pause: () => void | Promise<void>;
  seekTo: (positionMs: number) => void | Promise<void>;
  setRate: (rate: number) => void | Promise<void>;
  setLoopRange: (range: LoopRange | null) => void;
  clearLoopRange: () => void;
  /** Optional native/webview player stop boundary (in same coordinate space as positionMs). */
  setStopAtMs?: (stopMs: number | null) => void;
  /** Retry media download / load after a recoverable playback or network error. */
  retry?: () => void;
  /** Live current position reader that does not require root React re-renders. */
  getPositionMs?: () => number;
  /** Subscribes to high-frequency position updates; returns unsubscribe callback. */
  subscribePosition?: (listener: PlaybackPositionListener) => () => void;
};

export type TokenRefreshAdapter = (failedAccessToken?: string) => Promise<string | null>;

export type MediaAuthAdapter = {
  getValidAccessToken: () => Promise<string | null>;
  refreshSession: TokenRefreshAdapter;
  invalidateSession?: () => Promise<void>;
};

export type AbLoopAction = {
  shouldSeek: boolean;
  targetMs: number;
};

export function clampPlaybackRate(rate: number): number {
  if (!Number.isFinite(rate)) {
    return 1.0;
  }
  const clamped = Math.min(PLAYBACK_RATE_MAX, Math.max(PLAYBACK_RATE_MIN, rate));
  return Math.round(clamped * 100) / 100;
}

export function normalizeLoopRange(range: LoopRange | null): LoopRange | null {
  if (!range) return null;
  if (!Number.isFinite(range.startMs) || !Number.isFinite(range.endMs)) {
    return null;
  }
  const startMs = Math.max(0, Math.round(range.startMs));
  const endMs = Math.round(range.endMs);
  if (endMs <= startMs) {
    return null;
  }
  return { startMs, endMs };
}

export function computeAbLoopAction(
  positionMs: number,
  loopRange: LoopRange | null,
): AbLoopAction {
  const normalized = normalizeLoopRange(loopRange);
  if (!normalized || !Number.isFinite(positionMs)) {
    return { shouldSeek: false, targetMs: Math.max(0, Number.isFinite(positionMs) ? positionMs : 0) };
  }
  if (positionMs >= normalized.endMs) {
    return { shouldSeek: true, targetMs: normalized.startMs };
  }
  return { shouldSeek: false, targetMs: Math.max(0, positionMs) };
}

export function formatTimeMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

export async function refreshMediaToken(
  refreshSession: TokenRefreshAdapter,
  failedAccessToken?: string,
): Promise<string | null> {
  return refreshSession(failedAccessToken);
}
