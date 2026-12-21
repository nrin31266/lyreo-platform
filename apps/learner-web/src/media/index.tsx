import { RiVolumeUpLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useStudyPreferences } from '@/preferences/use-study-preferences';
import sample from '../../../mobile/src/media/lab-listening-sample.mp3';
import { AudioPlayer } from './audio';
import { Recorder } from './recorder';
import { YouTubePlayer } from './youtube';

export function Component() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const id = params.get('lessonId') ?? '';
  const lesson = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id) ? id : '';
  return <>
    <title>{t('media.title') + ' · Lyreo'}</title>
    <header className="page-heading">
      <h1>{t('media.title')}</h1>
      <p>{t('media.hint')}</p>
    </header>
    <div className="sound-grid grid gap-6">
      <div className="min-w-0 sound-panel rounded-2xl border border-border bg-surface">
        <Speakers key={lesson} lesson={lesson} />
      </div>
      <div className="min-w-0 sound-panel rounded-2xl border border-border bg-surface">
        <Recorder maxSeconds={10} maxBytes={8 * 1024 * 1024} />
      </div>
    </div>
  </>;
}

function Speakers({ lesson }: { lesson: string }) {
  const { t } = useTranslation();
  const { preferences, loading } = useStudyPreferences();
  const rate = preferences?.defaultPlaybackSpeed;
  const sources = ['audio', 'lesson', 'youtube'] as const;
  const [source, choose] = useState<typeof sources[number]>(lesson ? 'lesson' : 'audio');
  return <section>
    <h2 className="flex items-center gap-2 text-xl font-semibold">
      <RiVolumeUpLine aria-hidden className="text-primary" />{t('media.speaker')}
    </h2>
    <div className="my-4 flex flex-wrap gap-2">
      {sources.map(item => (lesson || item !== 'lesson') &&
        <Button key={item} variant={source === item ? 'secondary' : 'outline'} aria-pressed={source === item}
          onClick={() => choose(item)}>{t(`media.${item}`)}</Button>)}
    </div>
    {loading ? <p role="status">{t('media.loading')}</p>
      : source === 'youtube' ? <YouTubePlayer videoId="M7lc1UVf-VE" sourceStartMs={1200} sourceEndMs={10200} defaultRate={rate} />
      : source === 'lesson' ? <AudioPlayer source={{ path: '/api/v1/lessons/' + lesson + '/audio' }} defaultRate={rate} />
      : <AudioPlayer source={{ sample }} sourceStartMs={1200} sourceEndMs={10200} defaultRate={rate} />}
    <p className="mt-5 border-t border-border pt-4 text-sm text-muted">{t('media.youtubeHint')}</p>
  </section>;
}
