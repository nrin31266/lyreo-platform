import { RiDeleteBinLine, RiMicLine, RiPauseLine, RiPlayLine, RiStopLine } from '@remixicon/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { claimAudio } from '@/media/focus';
import { capture, supportIssue, type Failure } from './capture';

type Props = {
  maxSeconds: number;
  maxBytes: number;
  onRecorded?: (file: File | null) => void;
};
type Stage = 'idle' | 'pending' | 'recording' | 'finishing';
type Problem = Failure | 'playback' | 'hidden';

export function Recorder({ maxSeconds, maxBytes, onRecorded }: Props) {
  const { t } = useTranslation();
  const unsupported = supportIssue();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [level, setLevel] = useState<number | null>(0);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<Problem>();
  const [file, setFile] = useState<File>();
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const attempt = useRef<AbortController | null>(null);
  const finish = useRef<() => void>(undefined);
  const release = useRef<() => void>(undefined);
  const callback = useRef(onRecorded);
  useEffect(() => { callback.current = onRecorded; }, [onRecorded]);

  // Keep keyboard users on the primary action when the labeled control changes.
  const restoreControl = useRef(false);
  useEffect(() => {
    if (restoreControl.current && stage !== 'finishing') {
      restoreControl.current = false;
      controls.current?.querySelector('button')?.focus({ preventScroll: true });
    }
  }, [stage, file]);
  function keepFocus() {
    restoreControl.current = !!controls.current?.contains(document.activeElement);
  }

  function pause() {
    release.current?.();
    release.current = undefined;
    audio.current?.pause();
    setPlaying(false);
  }

  function discard(problem?: Problem) {
    if (!document.hidden) keepFocus();
    attempt.current?.abort();
    attempt.current = null;
    finish.current = undefined;
    pause();
    setStage('idle');
    setFile(undefined);
    setLevel(0);
    setError(problem);
  }

  useEffect(() => {
    const lifetime = new AbortController();
    const { signal } = lifetime;
    function hide() {
      if (attempt.current || audio.current?.hasAttribute('src')) discard('hidden');
    }
    const media = navigator.mediaDevices;
    async function refresh() {
      try {
        const list = await media.enumerateDevices();
        if (signal.aborted) return;
        const inputs = list.filter(item => item.kind === 'audioinput' && item.deviceId);
        setDevices(inputs);
        setDevice(previous => inputs.some(input => input.deviceId === previous) ? previous : '');
      } catch { /* Default input still works when enumeration is restricted. */ }
    }
    if (!unsupported) {
      void refresh();
      media.addEventListener('devicechange', refresh, { signal });
      void navigator.permissions?.query({ name: 'microphone' as PermissionName }).then(permission => {
        if (signal.aborted) return;
        permission.addEventListener('change', () => {
          if (permission.state === 'denied') discard('denied');
          else void refresh();
        }, { signal });
      }).catch(() => {});
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); }, { signal });
    window.addEventListener('pagehide', hide, { signal });
    return () => {
      lifetime.abort();
      attempt.current?.abort();
      release.current?.();
    };
  }, [unsupported]);

  useEffect(() => {
    const player = audio.current;
    if (!file || !player) return;
    const url = URL.createObjectURL(file);
    player.src = url;
    callback.current?.(file);
    return () => {
      player.pause();
      player.removeAttribute('src');
      URL.revokeObjectURL(url);
      callback.current?.(null);
    };
  }, [file]);

  function start() {
    if (attempt.current || unsupported || document.hidden) return;
    keepFocus();
    const controller = new AbortController();
    attempt.current = controller;
    const { signal } = controller;
    setStage('pending');
    setElapsed(0);
    setError(undefined);
    void capture({
      signal, maxBytes, maxSeconds, device,
      started: stop => {
        keepFocus();
        finish.current = stop;
        setStage('recording');
        // Labels and additional devices may appear only after permission is granted.
        void navigator.mediaDevices.enumerateDevices?.().then(items => {
          if (!signal.aborted) setDevices(items.filter(item => item.kind === 'audioinput' && item.deviceId));
        }).catch(() => {});
      },
      level: (value, seconds) => { setLevel(value); setElapsed(seconds); },
      fail: discard,
      ready: result => {
        if (controls.current?.contains(document.activeElement)) keepFocus();
        controller.abort();
        attempt.current = null;
        finish.current = undefined;
        setStage('idle');
        setLevel(0);
        setFile(result);
      },
    });
  }

  function play() {
    const player = audio.current;
    if (!player) return;
    const lease = claimAudio(pause);
    release.current = lease;
    setPlaying(true);
    setError(undefined);
    void player.play().catch(() => {
      if (release.current !== lease) return;
      pause();
      setError('playback');
    });
  }

  return (
    <section className="min-w-0 space-y-4">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        <RiMicLine aria-hidden className="text-primary" />{t('recorder.title')}
      </h2>
      {unsupported ? <p role="status">{t(`recorder.${unsupported}`)}</p> : <>
        <p className="text-muted">{t('recorder.hint', { seconds: maxSeconds })}</p>
        <label className="grid min-w-0 gap-2 font-medium">
          {t('recorder.device')}
          <select className="min-h-11 w-full min-w-0 truncate rounded-xl border border-input bg-surface px-3"
            value={device} disabled={stage !== 'idle'} onChange={event => setDevice(event.target.value)}>
            <option value="">{t('recorder.default')}</option>
            {devices.map((input, index) => <option key={input.deviceId} value={input.deviceId}>
              {input.label || t('recorder.input', { number: index + 1 })}
            </option>)}
          </select>
        </label>
        <div className="space-y-1">
          <div className="flex flex-wrap justify-between gap-1 text-sm font-medium">
            <span>{t('recorder.level')}</span>
            {stage === 'recording' && <span className="tabular-nums">{t('recorder.time', { elapsed, seconds: maxSeconds })}</span>}
          </div>
          <div role="meter" aria-label={t('recorder.level')} aria-valuenow={Math.round((level ?? 0) * 100)}
            aria-valuemin={0} aria-valuemax={100} className="h-3 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-success" style={{ width: `${(level ?? 0) * 100}%` }} />
          </div>
        </div>
        <div role="status" className="text-sm text-muted">
          {stage === 'pending' && t('recorder.pending')}
          {stage === 'finishing' && t('recorder.finishing')}
          {stage === 'recording' && level === null && t('recorder.meterUnavailable')}
          {file && t('recorder.ready', { format: file.type, size: Math.ceil(file.size / 1024) })}
        </div>
        {error && <p role="alert" className="font-medium text-danger">{t(`recorder.${error}`)}</p>}
        <audio hidden preload="none" ref={audio} onEnded={pause} onPause={() => { if (audio.current?.paused) pause(); }} />
        <div ref={controls} className="flex flex-wrap gap-3">
          {stage === 'idle' && !file && <Button type="button" onClick={start}>
            <RiMicLine aria-hidden />{t('recorder.start')}
          </Button>}
          {stage === 'pending' && <Button type="button" variant="outline" onClick={() => discard()}>{t('recorder.cancel')}</Button>}
          {(stage === 'recording' || stage === 'finishing') && <Button type="button" variant="destructive"
            disabled={stage === 'finishing'} onClick={() => { keepFocus(); setStage('finishing'); finish.current?.(); }}>
            <RiStopLine aria-hidden />{t('recorder.stop')}
          </Button>}
          {file && <>
            <Button type="button" onClick={playing ? pause : play}>
              {playing ? <RiPauseLine aria-hidden /> : <RiPlayLine aria-hidden />}
              {playing ? t('recorder.pause') : t('recorder.play')}
            </Button>
            <Button type="button" variant="outline" onClick={() => discard()}>
              <RiDeleteBinLine aria-hidden />{t('recorder.delete')}
            </Button>
          </>}
        </div>
      </>}
    </section>
  );
}
