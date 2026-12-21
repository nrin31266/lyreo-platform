import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HttpError, type ApiClient } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { Button } from '@/components/ui/button';
import { useLearner } from '@/auth/gate';
import { Controls } from './controls';
import { claimAudio } from './focus';
import type { LoopRange, Playback, PlaybackProps } from './types';

type Source = { path: string } | { sample: string };
type Props = PlaybackProps & { source: Source; onDenied?: (error: HttpError) => void };

export async function protectedAudio(api: ApiClient, path: string, signal: AbortSignal) {
  const { blob, status, headers } = await api.binary(path, { headers: { Range: 'bytes=0-' }, signal });
  if (!blob?.size || !blob.type.startsWith('audio/') ||
      (status === 206 && headers.get('Content-Range') !== 'bytes 0-' + (blob.size - 1) + '/' + blob.size)) {
    throw new HttpError(status, 'INVALID_AUDIO');
  }
  return blob;
}

export function AudioPlayer(props: Props) {
  const { source, sourceStartMs, sourceEndMs } = props;
  const [attempt, retry] = useState(0);
  const key = JSON.stringify([source, sourceStartMs, sourceEndMs, attempt]);
  return <AudioTrack {...props} key={key} retry={() => retry(value => value + 1)} />;
}

function AudioTrack({ source, onDenied, sourceStartMs = 0, sourceEndMs, defaultRate = 1, onController, retry }: Props & {
  retry: () => void;
}) {
  const { api } = useLearner();
  const { t } = useTranslation();
  const media = useRef<HTMLAudioElement>(null);
  const [player, setPlayer] = useState<Playback>();
  const [error, setError] = useState<unknown>();
  const [manual, setManual] = useState(false);
  const path = 'path' in source ? source.path : undefined;
  const sample = 'sample' in source ? source.sample : undefined;
  const startRate = useRef(defaultRate);

  useEffect(() => {
    const audio = media.current!;
    const pending = new AbortController();
    const signal = AbortSignal.any([pending.signal, api.signal]);
    let blobUrl: string | undefined;
    let frame = 0;
    let release = () => {};
    let loop: LoopRange | null = null;
    let stopAt: number | null = null;
    let duration = 0;
    let position = 0;
    let last = 0;
    let intent = 0;
    let requested = false;
    const rate = Math.min(2, Math.max(.5, startRate.current));
    const rates = Array.from(new Set([.5, .75, 1, 1.25, 1.5, 1.75, 2, rate])).sort((a, b) => a - b);
    const relative = () => Math.round(Math.max(0, Math.min(duration, audio.currentTime * 1000 - sourceStartMs)));
    function publish() {
      if (!duration || signal.aborted) return;
      position = relative();
      setPlayer({ durationMs: duration, positionMs: position, playing: !audio.paused, rate: audio.playbackRate,
        rates, loop, play, pause, seek, setRate, setLoop, setStopAt });
    }
    function pause() {
      ++intent;
      requested = false;
      audio.pause();
      cancelAnimationFrame(frame);
      release();
      publish();
    }
    function seek(ms: number) {
      if (!Number.isFinite(ms) || signal.aborted) return;
      const bounded = Math.min(loop?.endMs ?? duration, Math.max(loop?.startMs ?? 0, ms));
      audio.currentTime = (sourceStartMs + bounded) / 1000;
      publish();
    }
    function setRate(value: number) {
      if (rates.includes(value)) audio.playbackRate = value;
      publish();
    }
    function setStopAt(value: number | null) {
      stopAt = value !== null && Number.isFinite(value) ? Math.min(duration, Math.max(0, value)) : null;
    }
    function reachedStop(ms: number) {
      if (stopAt === null || ms < stopAt) return false;
      const end = stopAt;
      stopAt = null;
      pause();
      seek(end);
      return true;
    }
    function setLoop(range: LoopRange | null) {
      if (range && !(range.startMs >= 0 && range.endMs > range.startMs && range.endMs <= duration)) return;
      loop = range;
      if (loop) seek(loop.startMs);
      else publish();
    }
    function fail(reason: unknown) {
      if (signal.aborted) return;
      pause();
      if (reason instanceof HttpError && [403, 404].includes(reason.status)) onDenied?.(reason);
      setError(reason);
    }
    function tick(now: number) {
      if (signal.aborted || audio.paused) return;
      const ms = relative();
      if (reachedStop(ms)) return;
      if (loop && ms >= loop.endMs) seek(loop.startMs);
      else if (ms >= duration) {
        pause();
        seek(duration);
        return;
      }
      if (now - last >= 80) { publish(); last = now; }
      frame = requestAnimationFrame(tick);
    }
    function play() {
      if (signal.aborted || document.hidden) return;
      if (relative() >= (loop?.endMs ?? stopAt ?? duration) - 1) seek(loop?.startMs ?? 0);
      const request = ++intent;
      requested = true;
      release = claimAudio(pause);
      setManual(false);
      void audio.play().then(() => {
        if (request !== intent || signal.aborted) return;
        publish();
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(tick);
      }).catch(reason => {
        if (signal.aborted || request !== intent) return;
        if (reason.name === 'NotAllowedError') { pause(); setManual(true); }
        else fail(reason);
      });
    }
    function initialize() {
      const end = Math.min(audio.duration * 1000, sourceEndMs ?? Infinity);
      duration = Math.floor(end - sourceStartMs);
      if (sourceStartMs < 0 || duration <= 0 || !Number.isFinite(duration)) {
        duration = 0;
        fail(new Error('Invalid audio range'));
        return;
      }
      audio.playbackRate = rate;
      seek(0);
    }
    function dispose() {
      pause();
      setPlayer(undefined);
      audio.removeAttribute('src');
      audio.load();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    }
    audio.addEventListener('loadedmetadata', initialize, { signal });
    audio.addEventListener('pause', publish, { signal });
    audio.addEventListener('ended', () => {
      if (!requested || reachedStop(duration)) return;
      if (loop && !document.hidden) { seek(loop.startMs); play(); }
      else pause();
    }, { signal });
    audio.addEventListener('error', () => fail(audio.error), { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }, { signal });
    window.addEventListener('pagehide', pause, { signal });
    signal.addEventListener('abort', dispose, { once: true });
    if (path) {
      void protectedAudio(api, path, signal).then(blob => {
        if (!signal.aborted) {
          blobUrl = URL.createObjectURL(blob);
          audio.src = blobUrl;
        }
      }).catch(fail);
    } else if (sample) audio.src = sample;
    return () => pending.abort();
  }, [api, path, sample, sourceStartMs, sourceEndMs, onDenied]);

  useEffect(() => { onController?.(error ? null : player ?? null); }, [onController, player, error]);
  useEffect(() => () => onController?.(null), [onController]);

  return <>
    <audio ref={media} preload="metadata" />
    {error instanceof HttpError && error.code !== 'INVALID_AUDIO' ? <RequestError error={error} retry={retry} />
      : error ? <div role="alert">{t('media.error')} <Button onClick={retry}>{t('media.retry')}</Button></div>
      : player ? <Controls player={player} /> : <p role="status">{t('media.loading')}</p>}
    {manual && <p role="alert">{t('media.manual')}</p>}
  </>;
}
