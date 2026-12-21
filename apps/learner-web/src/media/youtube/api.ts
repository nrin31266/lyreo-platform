export type IFramePlayer = {
  destroy(): void;
  playVideo(): void;
  pauseVideo(): void;
  cueVideoById(options: { videoId: string; startSeconds: number; endSeconds?: number }): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getDuration(): number;
  getCurrentTime(): number;
  getPlaybackRate(): number | undefined;
  getAvailablePlaybackRates(): number[] | undefined;
  setPlaybackRate(rate: number): void;
};

type YouTube = {
  Player: new (node: HTMLElement, options: {
    width: string;
    height: string;
    videoId: string;
    playerVars: { origin: string; autoplay: 0; controls: 1; playsinline: 1 };
    events: {
      onReady(): void;
      onStateChange(event: { data: number }): void;
      onPlaybackRateChange(): void;
      onAutoplayBlocked(): void;
      onError(event: { data: number }): void;
    };
  }) => IFramePlayer;
};

declare global {
  interface Window {
    YT?: YouTube;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YouTube> | undefined;
let cancel: (() => void) | undefined;
let consumers = 0;

export function loadYouTube(signal: AbortSignal) {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  consumers++;
  signal.addEventListener('abort', () => {
    consumers--;
    if (!consumers) cancel?.();
  }, { once: true });
  if (loading) return loading;
  loading = new Promise<YouTube>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(fail, 15000);

    function cleanup() {
      clearTimeout(timeout);
      script.onerror = null;
      if (window.onYouTubeIframeAPIReady === ready) window.onYouTubeIframeAPIReady = previous;
      loading = undefined;
      cancel = undefined;
    }
    function fail() {
      cleanup();
      script.remove();
      reject(new Error('YouTube player unavailable'));
    }
    function ready() {
      if (window.YT?.Player) {
        cleanup();
        resolve(window.YT);
      } else fail();
      previous?.();
    }

    cancel = fail;
    window.onYouTubeIframeAPIReady = ready;
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}
