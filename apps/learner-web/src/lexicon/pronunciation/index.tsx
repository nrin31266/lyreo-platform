import { RiCloseLine, RiPauseLine, RiVolumeUpLine } from '@remixicon/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { HttpError } from '@/api/client';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { protectedAudio } from '@/media/audio';
import { claimAudio } from '@/media/focus';
import type { LexiconEntry, LexiconPlayback, LexiconRecording } from '../types';

function publicLink(value: string) {
  if (!URL.canParse(value)) return;
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || url.hash ||
    !['commons.wikimedia.org', 'creativecommons.org', 'www.gnu.org'].includes(url.hostname)) return;
  url.protocol = 'https:';
  return url.href;
}

function Details({ rights, recording }: { rights: LexiconPlayback['attribution']; recording: LexiconRecording }) {
  const { t } = useTranslation();
  const source = recording.pronunciationContext?.source;
  const labels = recording.pronunciationContext?.labels;
  const sourceLabels = Array.isArray(labels) ? labels.filter(label => typeof label === 'string') : [];
  const page = publicLink(rights?.sourcePage || recording.sourceUrl || '');
  const license = publicLink(rights?.licenseUrl ?? '');
  return <details className="min-w-0 rounded-xl bg-muted-surface px-3 text-sm">
    <summary className="cursor-pointer py-3 font-medium">{t('pronunciation.details')}</summary>
    <div className="space-y-1 pb-3">
      {recording.audioFile && <p>{recording.audioFile}</p>}
      {typeof source === 'string' && <p>{source}</p>}
      {sourceLabels.length > 0 && <p>{sourceLabels.join(' · ')}</p>}
      {rights && <>
        <p className="font-medium">{rights.title}</p>
        {rights.author && <p>{rights.author}</p>}
        {rights.credit && <p>{rights.credit}</p>}
        <p>{rights.licenseName}</p>
        <p>{t(rights.modified ? 'pronunciation.modified' : 'pronunciation.original')}</p>
        {rights.sourceRevision && <p>{t('pronunciation.revision', { revision: rights.sourceRevision })}</p>}
      </>}
      <div className="flex flex-wrap gap-x-4 text-primary underline">
        {page && <a href={page} rel="noreferrer" target="_blank">{t('pronunciation.source')}</a>}
        {license && <a href={license} rel="noreferrer" target="_blank">{t('pronunciation.license')}</a>}
      </div>
    </div>
  </details>;
}

type RecordingProps = { entryId: string; form: string; number: number; recording: LexiconRecording };

function Recording({ entryId, form, number, recording }: RecordingProps) {
  const { t } = useTranslation();
  const { api } = useLearner();
  const [status, setStatus] = useState<'play' | 'cancel' | 'pause'>('play');
  const [rights, setRights] = useState<LexiconPlayback['attribution']>();
  const [error, setError] = useState<HttpError>();
  const [wait, setWait] = useState(0);
  const current = useRef<{ stop: () => void; toggle: () => void } | null>(null);
  const path = `/api/v1/lexicon/${entryId}/pronunciations/${recording.id}`;
  const eligible = /^[\w-]+$/.test(entryId) && /^[\w-]+$/.test(recording.id) && recording.audioEndpoint === path + '/audio';

  useEffect(() => () => current.current?.stop(), [api, path, eligible]);

  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(Math.max(0, Math.ceil(((error?.retryAt ?? 0) - Date.now()) / 1000))), 1000);
    return () => clearTimeout(timer);
  }, [error, wait]);

  async function toggle() {
    if (current.current) {
      current.current.toggle();
      return;
    }
    if (!eligible || api.signal.aborted || wait) return;
    setError(undefined);
    setStatus('cancel');
    const pending = new AbortController();
    const { signal } = pending;
    let url: string | undefined;
    let audio: HTMLAudioElement | undefined;
    const release = claimAudio(stop);
    current.current = { stop, toggle: stop };
    api.signal.addEventListener('abort', stop, { signal });
    document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); }, { signal });

    function stop() {
      if (signal.aborted) return;
      pending.abort();
      release();
      audio?.pause();
      if (url) URL.revokeObjectURL(url);
      current.current = null;
      setStatus('play');
    }
    function fail(reason: unknown) {
      if (signal.aborted) return;
      stop();
      const problem = reason instanceof HttpError ? reason : new HttpError(0, 'INVALID_AUDIO');
      setError(problem);
      setWait(Math.max(0, Math.ceil(((problem.retryAt ?? 0) - Date.now()) / 1000)));
    }
    async function play() {
      if (!audio || signal.aborted) return;
      current.current = { stop, toggle: stop };
      setError(undefined);
      try {
        await audio.play();
        if (!signal.aborted) {
          setStatus('pause');
          current.current = { stop, toggle() {
            audio?.pause();
            current.current = { stop, toggle: play };
            setStatus('play');
          } };
        }
      } catch (reason) {
        if (!signal.aborted && reason instanceof DOMException && reason.name === 'NotAllowedError') {
          current.current = { stop, toggle: play };
          setStatus('play');
          setError(new HttpError(0, 'BLOCKED'));
        } else fail(reason);
      }
    }
    try {
      const descriptor = await api.request<LexiconPlayback>(path + '/playback', { signal, timeoutMs: 75_000 });
      if (signal.aborted) return;
      if (descriptor?.audioEndpoint !== path + '/audio' || typeof descriptor.audioVersion !== 'string' ||
          !/^[a-f\d-]{32,64}$/i.test(descriptor.audioVersion)) {
        throw new HttpError(502, 'INVALID_AUDIO');
      }
      setRights(descriptor.attribution);
      const data = await protectedAudio(api, descriptor.audioEndpoint, signal);
      if (signal.aborted) return;
      url = URL.createObjectURL(data);
      audio = new Audio(url);
      audio.addEventListener('ended', stop, { signal });
      audio.addEventListener('error', fail, { signal });
      await play();
    } catch (reason) { fail(reason); }
  }

  const region = recording.regions.join(' · ') || t('pronunciation.unknown', { number });
  const Icon = status === 'pause' ? RiPauseLine : status === 'cancel' ? RiCloseLine : RiVolumeUpLine;
  const message = error?.status === 404 ? 'missing' : error?.code === 'AUDIO_PREPARATION_BUSY' ? 'busy'
    : error?.code === 'BLOCKED' ? 'blocked' : 'failed';
  return <div className="min-w-0 space-y-2">
    {eligible ? <Button type="button" className="max-w-full" variant={status === 'play' ? 'secondary' : 'default'}
      disabled={wait > 0} aria-label={[t(`pronunciation.${status}`, { number }), region, form].join(' · ')}
      onClick={() => void toggle()}>
      <Icon aria-hidden />{region}
    </Button> : <p className="text-sm text-muted">{region} · {t('pronunciation.missing')}</p>}
    {status === 'cancel' && <p role="status" className="text-sm">{t('pronunciation.loading')}</p>}
    {error && <div role="alert" className="text-sm text-danger">
      {t(`pronunciation.${message}`)} {wait > 0 && t('request.wait', { seconds: wait })}
      {error.correlationId && <p>{t('request.reference', { id: error.correlationId })}</p>}
    </div>}
    {Boolean(rights || recording.audioFile || recording.sourceUrl || recording.pronunciationContext?.source ||
      recording.pronunciationContext?.labels) &&
      <Details rights={rights ?? null} recording={recording} />}
  </div>;
}

export function Pronunciations({ entry }: { entry: LexiconEntry }) {
  const { t } = useTranslation();
  const ordered = entry.pronunciationVariants.flatMap(variant => variant.recordings);
  return <section className="min-w-0 wrap-anywhere">
    <h3 className="font-semibold">{t('pronunciation.title')}</h3>
    {!entry.pronunciationVariants.length && <p className="text-sm text-muted">{t('pronunciation.none')}</p>}
    <div className="divide-y divide-border">
      {entry.pronunciationVariants.map(variant => <div key={variant.id} className="space-y-2 py-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <strong lang="en">{variant.form}</strong>
          {variant.notation ? <>
            <span className="text-lg" lang="en">{variant.notation}</span>
            <span className="text-sm text-muted">{variant.notationSystem}</span>
          </> : <span className="text-sm text-muted">{t('pronunciation.noNotation')}</span>}
        </div>
        {variant.scopeStatus === 'EXPLICIT' && (variant.usage || variant.partOfSpeech) &&
          <p className="text-sm">{[variant.partOfSpeech, variant.usage].filter(Boolean).join(' · ')}</p>}
        {variant.recordings.length ? <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
          {variant.recordings.map(recording => <Recording key={entry.id + recording.id} number={ordered.indexOf(recording) + 1}
            recording={recording} form={variant.form} entryId={entry.id} />)}
        </div> : <p className="text-sm text-muted">{[...variant.regions, t('pronunciation.missing')].join(' · ')}</p>}
      </div>)}
    </div>
  </section>;
}
