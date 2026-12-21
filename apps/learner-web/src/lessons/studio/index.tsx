import { playEquippedCompletionSound } from '@/personalization/sound';
import { NoteLink } from '@/notebook/source';
import { RiArrowLeftLine, RiHeadphoneLine } from '@remixicon/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { SplitPane } from '@/components/split-pane';
import { Button } from '@/components/ui/button';
import { AudioPlayer } from '@/media/audio';
import type { Playback } from '@/media/types';
import { YouTubePlayer } from '@/media/youtube';
import { useStudyPreferences } from '@/preferences/use-study-preferences';
import { uuid } from '../catalog';
import type { LessonActivity, LessonDetail, LessonSentence } from '../types';
import { initialWatch, WatchOptions, type WatchSettings } from './settings';
import { Caption, Transcript } from './transcript';
import { Dictation } from '../dictation';
import { Shadowing } from '../shadowing';
import { useTransport } from './transport';

const empty: LessonSentence[] = [];
const denied = (error: unknown) => error instanceof HttpError && [403, 404].includes(error.status);

export function Component() {
  const { lessonId = '', activityId = '' } = useParams();
  const { t } = useTranslation();
  if (!uuid.test(lessonId) || !uuid.test(activityId)) return <div>
    <p role="alert">{t('lessons.missing')}</p><Link to="/lessons">{t('lessons.back')}</Link>
  </div>;
  return <Studio key={lessonId} id={lessonId.toLowerCase()} activityId={activityId.toLowerCase()} />;
}

function Studio({ id, activityId }: { id: string; activityId: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const detail = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'detail', id],
    gcTime: 0, refetchOnMount: 'always',
    queryFn: ({ signal }) => api.request<LessonDetail>('/api/v1/lessons/' + id, { signal }),
  });
  const lesson = detail.data;
  const activity = lesson?.activities.find(a => a.id === activityId && a.enabled);
  return <div className="min-w-0 space-y-4 wrap-anywhere">
    <Button variant="ghost" asChild><Link to={'/lessons/' + id + '?activityId=' + activityId}>
      <RiArrowLeftLine aria-hidden />{t('studio.back')}
    </Link></Button>
    {detail.error ? <RequestError error={detail.error} retry={() => void detail.refetch()} /> :
      !lesson ? <p role="status">{t('lessonDetail.loading')}</p> :
      lesson.id !== id || lesson.locked || !activity ? <p role="alert">{t('lessonDetail.unavailableActivity')}</p> :
      activity.activityType === 'DICTATION' ? <Dictation lesson={lesson} activityId={activity.id} /> :
      activity.activityType === 'SHADOWING' ? <Shadowing lesson={lesson} activityId={activity.id} /> :
      <Workspace key={lesson.revision} lesson={lesson} activityId={activity.id} />}
  </div>;
}

function Workspace({ lesson, activityId }: { lesson: LessonDetail; activityId: string }) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const preferences = useStudyPreferences();
  const [player, setPlayer] = useState<Playback | null>(null);
  const [failure, deny] = useState<unknown>();
  const path = '/api/v1/lessons/' + lesson.id + '/activities/' + activityId;
  const query = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'activity', lesson.id, lesson.revision, activityId],
    gcTime: 0, refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const data = await api.request<LessonActivity>(path, { signal });
      if (data.lessonId !== lesson.id || data.revision !== lesson.revision || data.activity.id !== activityId ||
        !data.activity.enabled || data.activity.activityType !== 'WATCH') throw new HttpError(409, 'STALE_REVISION');
      return data;
    },
  });
  const storageKey = 'lyreo.watch.v1.' + me.id;
  const [changed, change] = useState<Partial<WatchSettings>>({});
  const settings = useMemo(() => ({
    ...initialWatch(storageKey, preferences.preferences), ...changed,
  }), [storageKey, preferences.preferences, changed]);
  useEffect(() => () => { document.dispatchEvent(new Event('lyreo:hide-context')); }, []);
  const data = query.error || failure ? undefined : query.data;
  const sentences = data?.sentences ?? empty;
  const { controls, ...cursor } = useTransport(sentences, player, settings.autoNext);
  const [params] = useSearchParams();
  const at = Number(params.get('at'));
  const sought = useRef(0);
  useEffect(() => {
    if (player && data && at > 0 && at <= player.durationMs && sought.current !== at) {
      sought.current = at;
      player.seek(at);
    }
  }, [at, data, player]);
  const error = query.error || failure;
  useEffect(() => {
    if (error || settings.listen) document.dispatchEvent(new Event('lyreo:hide-context'));
  }, [error, settings.listen]);
  if (error) return <RequestError error={error} retry={() => {
    if (error instanceof HttpError && error.status === 409) window.location.reload();
    else void query.refetch().then(result => { if (result.isSuccess) deny(undefined); });
  }} />;
  if (!data || preferences.loading) return <p role="status">{t('lessonDetail.loading')}</p>;
  const props = { ...cursor, sentences, positionMs: player?.positionMs ?? 0, settings };
  const playback = { onController: setPlayer, defaultRate: preferences.preferences?.defaultPlaybackSpeed };
  return <>
    <title>{lesson.title + ' · Lyreo'}</title>
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0"><p className="eyebrow">{t('studio.title')}</p><h1>{lesson.title}</h1>{data && <NoteLink source={"/lessons/"+lesson.id+"/activities/"+activityId+"?at="+Math.max(0, Math.floor(player?.positionMs ?? 0))} />}</div>
      <Button variant={settings.listen ? 'default' : 'outline'} aria-pressed={settings.listen}
        onClick={() => change({ ...changed, listen: !settings.listen })}>
        <RiHeadphoneLine aria-hidden />{t('studio.listen')}
      </Button>
    </header>
    <WatchOptions settings={settings} changed={changed} change={change} storageKey={storageKey} preferences={preferences} rate={player?.rate} />
    <SplitPane id="studio" label={t('studio.resize')} initialPercent={47}
      first={<section className="sound-panel space-y-4 rounded-2xl border border-border bg-surface">
        {!data ? <p role="status">{t('lessonDetail.loading')}</p> : <>
          {lesson.sourceType === 'YOUTUBE' && lesson.videoId ?
            <YouTubePlayer {...playback} videoId={lesson.videoId} sourceStartMs={lesson.sourceStartMs ?? 0}
              sourceEndMs={lesson.sourceEndMs ?? undefined} /> :
            lesson.audioReady ? <AudioPlayer {...playback} onDenied={deny} source={{ path: '/api/v1/lessons/' + lesson.id + '/audio' }} /> :
            <p role="status">{t('studio.noAudio')}</p>}
          <Caption {...props} />
          {controls}
        </>}
      </section>}
      second={<section className="rounded-2xl border border-border bg-surface">
        {!data ? <p role="status" className="p-4">{t('lessonDetail.loading')}</p> :
          !sentences.length ? <p role="status" className="p-4">{t('studio.empty')}</p> :
          <Transcript {...props} />}
      </section>} />
    {data && sentences.length > 0 && <FinishWatch key={activityId} data={data} path={path} deny={deny}
      ended={!!player && !player.playing && player.positionMs >= player.durationMs} />}
  </>;
}

function FinishWatch({ data, path, deny, ended }: {
  data: LessonActivity; path: string; deny: (error: unknown) => void; ended: boolean;
}) {
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const client = useQueryClient();
  const [key] = useState(() => crypto.randomUUID());
  const [pending, send] = useState(false);
  const [error, fail] = useState<unknown>();
  const [confirmed, mark] = useState(false);
  const completed = confirmed || data.activity.status === 'COMPLETED';
  async function finish() {
    if (pending || completed) return;
    send(true);
    fail(undefined);
    try {
      const result = await api.request<{ activityId: string; status: string }>(path + '/complete', {
        method: 'POST', idempotencyKey: key,
      });
      if (result.activityId !== data.activity.id || result.status !== 'COMPLETED') throw new HttpError(502);
      if (api.signal.aborted) return;
      mark(true);
      playEquippedCompletionSound();
      for (const scope of ['lessons', 'progress']) void client.invalidateQueries({ queryKey: ['learner', me.id, scope] });
    } catch (reason) {
      if (denied(reason)) deny(reason);
      else fail(reason);
    } finally { send(false); }
  }
  return <footer className="flex flex-wrap items-center justify-end gap-3">
    <p role="status">{completed ? t('studio.completed') : ended && t('studio.ended')}</p>
    {!completed && (error ? <RequestError error={error} retry={() => void finish()} /> :
      <Button disabled={pending} onClick={() => void finish()}>{t(pending ? 'studio.saving' : 'studio.complete')}</Button>)}
  </footer>;
}
