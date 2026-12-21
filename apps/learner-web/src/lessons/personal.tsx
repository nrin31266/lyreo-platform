import { RiArrowLeftLine, RiPlayCircleLine, RiScissorsCutLine } from '@remixicon/react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Slider } from 'radix-ui';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { Playback } from '@/media/types';
import { YouTubePlayer } from '@/media/youtube';
import { uuid } from './catalog';
import { SaveLesson } from './shelf';
import {
  createPersonalLesson, extractYouTubeLink, formatClockMs, getPersonalLibrary, inspectPersonalVideo,
  parseClockMs, PERSONAL_MAX_DURATION_MS, PERSONAL_MIN_DURATION_MS, validClip,
  type PersonalLessonEntry, type PersonalLibrary, type PersonalVideo,
} from './personal-api';
import './personal.css';

type Clip = Pick<PersonalLessonEntry, 'videoId' | 'startMs' | 'endMs'>;

export function Component() {
  const { t } = useTranslation();
  const { api, me } = useLearner();
  const retry: Clip | undefined = useLocation().state?.retry;
  const initial = extractYouTubeLink('youtu.be/' + retry?.videoId);
  const [link, edit] = useState(initial);
  const [active, inspect] = useState(initial);
  const [busy, setBusy] = useState(false);
  const normalized = extractYouTubeLink(link);
  const inspection = useQuery({
    queryKey: ['learner', me.id, 'personal-inspect', active], enabled: !!active,
    retry: false, staleTime: 600_000, refetchOnWindowFocus: false,
    queryFn: ({ signal }) => inspectPersonalVideo(api, active, signal),
  });
  const library = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'mine', ...(active ? [active] : [])],
    queryFn: ({ signal }) => getPersonalLibrary(api, active, signal),
    retry: false, refetchOnMount: 'always', gcTime: 0,
    refetchInterval: query => {
      const reset = Date.parse(query.state.data?.resetAt ?? '') - Date.now();
      return reset > 0 ? reset + 1000 : false;
    },
  });
  const video = inspection.data;
  return <div className="personal-create space-y-5">
    <title>{t('personal.title') + ' · Lyreo'}</title>
    <Link className="inline-flex items-center gap-2 text-sm font-semibold text-primary hover:underline" to="/lessons?tab=mine">
      <RiArrowLeftLine aria-hidden />{t('personal.back')}
    </Link>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1>{t('personal.title')}</h1>
      {library.isSuccess && <Quota library={library.data} />}
    </header>
    <form onSubmit={event => {
      event.preventDefault();
      if (!normalized || busy || inspection.isFetching) return;
      if (normalized === active) {
        void inspection.refetch();
        void library.refetch();
      } else inspect(normalized);
    }}>
      <label htmlFor="youtube-link" className="font-semibold">{t('personal.link')}</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Input id="youtube-link" className="flex-1 basis-64" value={link} maxLength={2048} disabled={busy}
          onChange={event => {
            edit(event.target.value);
            if (active && extractYouTubeLink(event.target.value) !== active) inspect('');
          }} placeholder={t('personal.linkPlaceholder')} inputMode="url" autoCapitalize="none" autoComplete="off" />
        <Button disabled={!normalized || busy || inspection.isFetching}><RiPlayCircleLine aria-hidden />{t('personal.inspect')}</Button>
      </div>
      <p className="mt-2 text-sm text-muted">{t('personal.hint')}</p>
      {!normalized && link && <p role="alert" className="text-danger">{t('personal.invalidLink')}</p>}
    </form>
    {library.isError && <RequestError error={library.error} retry={() => void library.refetch()} />}
    {active && <>
      {library.isSuccess && <Segments items={library.data.items} />}
      {inspection.isError ? <RequestError error={inspection.error} retry={() => void inspection.refetch()} />
        : !video ? <Skeleton className="h-52" role="status" aria-label={t('personal.inspect')} />
        : !video.embedAllowed || video.durationMs < PERSONAL_MIN_DURATION_MS || active !== 'https://youtu.be/' + video.videoId
          ? <p role="alert" className="text-danger">{t('personal.unavailable')}</p>
          : <Editor key={active} video={video} link={active} initial={retry} setBusy={setBusy}
              available={library.isSuccess && !inspection.isFetching} />}
    </>}
  </div>;
}

function Quota({ library }: { library: PersonalLibrary }) {
  const { t, i18n } = useTranslation();
  return <div className="text-sm">
    <strong>{t('personal.quota', library)}</strong>
    {library.resetAt && <p className="text-muted">{t('personal.reset', {
      time: new Date(library.resetAt).toLocaleString(i18n.language, {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
      }),
    })}</p>}
  </div>;
}

function Segments({ items }: { items: PersonalLessonEntry[] }) {
  const { t } = useTranslation();
  if (!items.length) return <p role="status" className="text-sm text-muted">{t('personal.none')}</p>;
  return <section className="space-y-2">
    <h2 className="font-bold">{t('personal.existing')}</h2>
    <ul className="divide-y divide-border">
      {items.filter(item => uuid.test(item.id)).map(item => <li key={item.id}
        className="flex flex-wrap items-center justify-between gap-3 py-2">
        <div>
          <Link className="font-semibold text-primary underline"
            to={(item.state === 'READY' ? '/lessons/' : '/lessons/personal/') + item.id}>{item.title}</Link>
          <p className="text-sm tabular-nums">{formatClockMs(item.startMs)} – {formatClockMs(item.endMs)} · {
            t(item.origin === 'CREATED' ? 'personal.private' : 'personal.public')}</p>
        </div>
        {item.origin === 'SAVED' && <SaveLesson lessonId={item.id} />}
      </li>)}
    </ul>
  </section>;
}

function Editor({ video, link, initial, available, setBusy }: {
  video: PersonalVideo; link: string; initial?: Clip; available: boolean; setBusy(value: boolean): void;
}) {
  const { api, me } = useLearner();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { durationMs: duration, videoId } = video;
  const [player, control] = useState<Playback | null>(null);
  const [[from, to], edit] = useState(() => initial?.videoId === videoId && validClip(initial.startMs, initial.endMs, duration)
    ? [formatClockMs(initial.startMs), formatClockMs(initial.endMs)]
    : ['0:00', formatClockMs(Math.min(duration, PERSONAL_MAX_DURATION_MS))]);
  const start = parseClockMs(from);
  const end = parseClockMs(to);
  const valid = validClip(start, end, duration);
  const intent = useRef<{ start: number; end: number; key: ReturnType<typeof crypto.randomUUID> } | null>(null);
  const create = useMutation({
    mutationFn: async () => {
      if (intent.current?.start !== start || intent.current.end !== end) {
        intent.current = { start, end, key: crypto.randomUUID() };
      }
      const result = await createPersonalLesson(api, link, start, end, intent.current.key);
      if (!uuid.test(result.id)) throw new HttpError(502);
      return result.id;
    },
    onSettled: () => {
      if (api.signal.aborted) return;
      void client.invalidateQueries({ queryKey: ['learner', me.id, 'lessons', 'mine'] });
      void client.invalidateQueries({ queryKey: ['learner', me.id, 'entitlements'] });
    },
  });
  function submit() {
    if (!valid || !available || create.isPending) return;
    setBusy(true);
    create.mutate(undefined, {
      onSettled: () => setBusy(false),
      onSuccess: id => { if (!api.signal.aborted) void navigate('/lessons/personal/' + id, { replace: true }); },
    });
  }
  function change(a: string, b: string) {
    if (create.isPending) return;
    if (player?.loop) player.setLoop(null);
    player?.setStopAt(null);
    if (create.isError) create.reset();
    edit([a, b]);
  }
  function preview(edge: number) {
    if (!player || !valid) return;
    player.setLoop(null);
    player.setStopAt(edge ? end : start + 3000);
    player.seek(edge ? end - 3000 : start);
    player.play();
  }
  const limit = create.error instanceof HttpError ? create.error.limitType : null;
  const issue = limit === 'ACTIVE' || limit === 'QUEUE' || limit === 'DAILY' || limit === 'RANGE' ? limit : null;
  return <section className="clip-editor">
    <div className="min-w-0">
      <h2 className="text-xl font-bold">{video.title}</h2>
      <p className="mb-3 text-sm text-muted">{t('personal.videoDuration', { duration: formatClockMs(duration) })}</p>
      <YouTubePlayer videoId={videoId} sourceEndMs={duration} onController={control} />
    </div>
    <fieldset className="min-w-0 space-y-4" disabled={create.isPending}>
      <legend className="mb-2 flex items-center gap-2 text-lg font-bold"><RiScissorsCutLine aria-hidden />{t('personal.clip')}</legend>
      <p className="text-sm text-muted">{t('personal.format')}</p>
      <Slider.Root className="clip-slider" max={duration} step={1} minStepsBetweenThumbs={PERSONAL_MIN_DURATION_MS}
        disabled={create.isPending} value={valid ? [start, end] : [0, Math.min(duration, PERSONAL_MAX_DURATION_MS)]}
        onValueChange={([a, b]) => {
          if (b - a > PERSONAL_MAX_DURATION_MS) {
            if (a === start) a = b - PERSONAL_MAX_DURATION_MS;
            else b = a + PERSONAL_MAX_DURATION_MS;
          }
          change(formatClockMs(a), formatClockMs(b));
        }}>
        <Slider.Track className="clip-track"><Slider.Range className="clip-range" /></Slider.Track>
        <Slider.Thumb className="clip-thumb" aria-label={t('personal.start')} aria-valuetext={from} />
        <Slider.Thumb className="clip-thumb" aria-label={t('personal.end')} aria-valuetext={to} />
      </Slider.Root>
      <div className="clip-fields">
        {[from, to].map((value, edge) => <div key={edge} className="min-w-0 space-y-1">
          <label className="text-sm font-semibold">{t(edge ? 'personal.to' : 'personal.from')}
            <Input value={value} className="mt-1 tabular-nums" spellCheck={false} maxLength={10} aria-invalid={!valid}
              onChange={e => edge ? change(from, e.target.value) : change(e.target.value, to)} />
          </label>
          <Button variant="ghost" disabled={!player} onClick={() => {
            const mark = formatClockMs(Math.round(player!.positionMs));
            if (edge) change(from, mark);
            else change(mark, to);
          }}>{t(edge ? 'personal.markEnd' : 'personal.markStart')}</Button>
          <Button variant="outline" disabled={!valid || !player} onClick={() => preview(edge)}>
            {t(edge ? 'personal.previewEnd' : 'personal.previewStart')}
          </Button>
        </div>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" disabled={!player || !valid} aria-pressed={!!player?.loop} onClick={() => {
          if (!player) return;
          player.setStopAt(null);
          player.setLoop(player.loop ? null : { startMs: start, endMs: end });
        }}>{t('personal.loop')}</Button>
        <Button variant="ghost" onClick={() => change('0:00', formatClockMs(Math.min(duration, PERSONAL_MAX_DURATION_MS)))}>
          {t(duration <= PERSONAL_MAX_DURATION_MS ? 'personal.full' : 'personal.default')}
        </Button>
      </div>
      {valid ? <p role="status" className="font-semibold tabular-nums">{t('personal.selectedDuration', { duration: formatClockMs(end - start) })}</p>
        : <p role="alert" className="text-danger">{t('personal.rangeInvalid')}</p>}
      <p className="text-sm text-muted">{t('personal.notice')}</p>
      <Button className="w-full" size="lg" disabled={!valid || !available || create.isPending} onClick={submit}>
        {t(create.isPending ? 'personal.sending' : 'personal.create')}
      </Button>
      {issue && <p className="text-danger">{t(`personal.${issue}`)}</p>}
      {create.error && <RequestError error={create.error} retry={!issue && available ? submit : undefined} />}
    </fieldset>
  </section>;
}
