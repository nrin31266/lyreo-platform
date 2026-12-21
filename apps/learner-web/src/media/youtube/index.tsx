import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Controls } from '@/media/controls';
import { claimAudio } from '@/media/focus';
import type { Playback, PlaybackProps } from '@/media/types';
import { loadYouTube, type IFramePlayer } from './api';

type Props = PlaybackProps & { videoId: string };
type Failure = 'failed' | 'referrer' | 'unavailable' | 'invalid';

export function YouTubePlayer(props: Props) {
  const { t } = useTranslation();
  const { videoId, sourceStartMs = 0, sourceEndMs } = props;
  const box = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const node = box.current!;
    const measure = () => setFits(node.clientWidth >= 200);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const valid = /^[a-zA-Z0-9_-]{11}$/.test(videoId) && Number.isFinite(sourceStartMs) && sourceStartMs >= 0 &&
    (sourceEndMs == null || (Number.isFinite(sourceEndMs) && sourceEndMs > sourceStartMs));

  return <div ref={box} className="min-w-0">
    {!valid ? <p role="alert">{t('youtube.invalid')}</p> : !fits ? <p role="status">{t('youtube.narrow')}</p> :
      <Embed {...props} key={[videoId, sourceStartMs, sourceEndMs, attempt].join(':')} retry={() => retry(n => n + 1)} />}
  </div>;
}

function Embed({ videoId, sourceStartMs = 0, sourceEndMs, defaultRate = 1, onController, retry }: Props & { retry(): void }) {
  const { t } = useTranslation(['learner', 'common']);
  const host = useRef<HTMLDivElement>(null);
  const notify = useRef(onController);
  const startRate = useRef(defaultRate);
  const [player, setPlayer] = useState<Playback | null>(null);
  const [failure, setFailure] = useState<Failure>();
  const [blocked, setBlocked] = useState(false);
  useEffect(() => { notify.current = onController; }, [onController]);

  useEffect(() => {
    const node = host.current!;
    let yt: IFramePlayer;
    const pending = new AbortController();
    let disposed = false;
    let visible = false;
    let state = -1;
    let ready = false;
    let stopAt: number | null = null;
    let release: (() => void) | undefined;
    let interval: number | undefined;
    let pendingUntil = 0;
    let timeout: number | undefined;
    let requestedRate = startRate.current;
    const initial = sourceEndMs == null ? 0 : sourceEndMs - sourceStartMs;
    const absolute = (ms: number) => (sourceStartMs + ms) / 1000;
    const clamp = (ms: number) => Math.max(0, Math.min(ms, model.durationMs || Infinity));

    function publish() {
      if (disposed || !ready) return;
      const next = { ...model };
      setPlayer(next);
      notify.current?.(next);
    }

    function stop() {
      clearInterval(interval);
      release?.();
      release = undefined;
      model.playing = false;
    }
    function pause() {
      if (disposed) return;
      stop();
      yt.pauseVideo();
      publish();
    }
    function cue(ms: number) {
      yt.cueVideoById({ videoId, startSeconds: absolute(ms), endSeconds: sourceEndMs == null ? undefined : sourceEndMs / 1000 });
    }

    const model: Playback = {
      positionMs: 0, durationMs: initial, playing: false, rate: 1, rates: [1], loop: null,
      play() {
        if (disposed || document.hidden || !visible) return;
        release = claimAudio(pause);
        if (model.durationMs && model.positionMs >= model.durationMs) model.seek(model.loop?.startMs ?? 0);
        yt.playVideo();
      },
      pause,
      seek(ms) {
        if (disposed || !Number.isFinite(ms)) return;
        model.positionMs = Math.min(model.loop?.endMs ?? Infinity, Math.max(model.loop?.startMs ?? 0, clamp(ms)));
        pendingUntil = performance.now() + 600;
        // seekTo starts a cued or ended player. Cue instead until a user presses Play.
        if (!model.playing && state !== 2) cue(model.positionMs);
        else yt.seekTo(absolute(model.positionMs), true);
        publish();
      },
      setLoop(range) {
        if (disposed) return;
        if (range && !(range.startMs >= 0 && range.endMs > range.startMs && range.endMs <= model.durationMs)) return;
        model.loop = range;
        if (range && (model.positionMs < range.startMs || model.positionMs >= range.endMs)) {
          return model.seek(range.startMs);
        }
        publish();
      },
      setStopAt(ms) {
        stopAt = ms != null && Number.isFinite(ms) ? clamp(ms) : null;
      },
      setRate(rate) {
        if (disposed || !model.rates.includes(rate)) return;
        requestedRate = rate;
        yt.setPlaybackRate(rate);
      },
    };

    function updateRates() {
      // The iframe may signal readiness before video metadata arrives.
      const rates = yt.getAvailablePlaybackRates();
      const rate = yt.getPlaybackRate();
      if (rates?.length) model.rates = rates;
      if (rate != null && rate > 0) model.rate = rate;
    }

    function tick() {
      if (disposed || !model.playing) return;
      const duration = Math.round(yt.getDuration() * 1000);
      if (duration > 0) {
        if (duration <= sourceStartMs) return fail('invalid');
        model.durationMs = Math.min(duration, sourceEndMs ?? duration) - sourceStartMs;
      }
      const ms = Math.round(yt.getCurrentTime() * 1000) - sourceStartMs;
      if (!Number.isFinite(ms)) return;
      if (performance.now() < pendingUntil && Math.abs(ms - model.positionMs) > 500) return;
      pendingUntil = 0;
      model.positionMs = clamp(ms);
      if (stopAt != null && ms >= stopAt) {
        stopAt = null;
        pause();
      } else if (model.loop && (ms >= model.loop.endMs || ms < model.loop.startMs - 100)) {
        model.seek(model.loop.startMs);
      } else if (ms < -100) {
        model.seek(0);
      } else if (model.durationMs && ms >= model.durationMs) {
        pause();
      } else publish();
    }

    function onStateChange({ data }: { data: number }) {
      if (disposed) return;
      state = data;
      if (data === 5 || data === 1) {
        ready = true;
        clearTimeout(timeout);
      }
      if (data === 1 || data === 3) {
        if (document.hidden || !visible) return pause();
        release ??= claimAudio(pause);
      }
      if (data === 3) clearInterval(interval);
      if (data === 1) {
        updateRates();
        if (requestedRate !== model.rate) model.setRate(requestedRate);
        setBlocked(false);
        model.playing = true;
        clearInterval(interval);
        interval = window.setInterval(tick, 100);
        tick();
      } else if (data === 0 || data === 2 || data === 5) {
        const repeat = data === 0 && stopAt == null && model.playing && model.loop && visible && !document.hidden;
        stop();
        if (data === 0) {
          model.positionMs = model.durationMs;
          stopAt = null;
          if (repeat && model.loop) {
            // seekTo restarts an ended video. Avoid racing playVideo against an async cue.
            release = claimAudio(pause);
            model.positionMs = model.loop.startMs;
            pendingUntil = performance.now() + 600;
            yt.seekTo(absolute(model.positionMs), true);
          }
        }
        if (data === 2 && !pendingUntil) {
          const time = yt.getCurrentTime();
          if (Number.isFinite(time)) model.positionMs = clamp(Math.round(time * 1000) - sourceStartMs);
        }
        if (data === 5) {
          updateRates();
          if (requestedRate !== model.rate) model.setRate(requestedRate);
        }
        publish();
      }
    }

    function hidden() {
      if (document.hidden && release) pause();
    }
    const visibility = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].intersectionRatio > .5;
      if (!visible && release) pause();
    }, { threshold: .5 });
    visibility.observe(node);
    document.addEventListener('visibilitychange', hidden);

    function cleanup() {
      if (disposed) return;
      disposed = true;
      pending.abort();
      clearTimeout(timeout);
      stop();
      document.removeEventListener('visibilitychange', hidden);
      visibility.disconnect();
      yt?.destroy();
      node.replaceChildren();
      notify.current?.(null);
    }
    function fail(reason: Failure) {
      if (disposed) return;
      cleanup();
      setPlayer(null);
      setFailure(reason);
    }

    void loadYouTube(pending.signal).then(api => {
      if (disposed) return;
      timeout = window.setTimeout(() => fail('failed'), 15000);
      const target = document.createElement('div');
      node.append(target);
      yt = new api.Player(target, {
        videoId, width: '100%', height: '100%',
        playerVars: { autoplay: 0, controls: 1, origin: location.origin, playsinline: 1 },
        events: {
          onReady() {
            if (disposed) return;
            // Wait for CUED before exposing Play. An earlier click can race the cue.
            cue(0);
          },
          onStateChange,
          onPlaybackRateChange() {
            if (disposed) return;
            updateRates();
            requestedRate = model.rate;
            publish();
          },
          onAutoplayBlocked() {
            if (disposed) return;
            stop();
            setBlocked(true);
            publish();
          },
          onError({ data }) {
            if (data === 153) fail('referrer');
            else if ([100, 101, 150].includes(data)) fail('unavailable');
            else fail(data === 2 ? 'invalid' : 'failed');
          },
        },
      });
    }).catch(() => fail('failed'));

    return cleanup;
  }, [videoId, sourceStartMs, sourceEndMs]);

  if (failure) return <div className="space-y-2">
    <p role="alert">{t(`youtube.${failure}`)}</p>
    <Button variant="outline" onClick={retry}>{t('common:actions.retry')}</Button>
  </div>;

  return <div className="space-y-3">
    <div className="aspect-video min-h-[250px] w-full" ref={host} />
    {!player && <p role="status">{t('youtube.loading')}</p>}
    {blocked && <p role="alert">{t('youtube.blocked')}</p>}
    {player && <Controls player={player} />}
  </div>;
}
