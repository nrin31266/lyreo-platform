import { RiFileTextLine, RiGalleryView2, RiHeadphoneLine, RiListUnordered, RiLockLine, RiYoutubeLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { categoryName, parseCatalog, updateCatalog } from './catalog';
import { Filters, type FilterProps } from './filters';
import { LessonOverview } from './overview';
import { SaveLesson, Shelf } from './shelf';
import type { LessonCatalogItem } from './types';
import './lessons.css';

export function Component() {
  const { t } = useTranslation();
  const [params, set] = useSearchParams();
  const catalog = parseCatalog(params);
  if (!catalog) return <div className="space-y-4">
    <p role="alert">{t('lessons.invalid')}</p>
    <Button onClick={() => set({}, { replace: true })}>{t('lessons.clear')}</Button>
  </div>;
  const change: FilterProps['change'] = (patch, replace) => set(updateCatalog(catalog, patch), { replace });
  return <div className="lesson-library">
    <title>{t('lessons.title') + ' · Lyreo'}</title>
    <header className="mb-7 flex flex-wrap items-center justify-between gap-4">
      <h1>{t('lessons.title')}</h1>
      <nav aria-label={t('lessons.title')} className="flex flex-wrap gap-2">
        {(['explore','mine'] as const).map(tab => <Button key={tab} asChild
          variant={catalog.mine === (tab === 'mine') ? 'default' : 'outline'}>
          <Link aria-current={catalog.mine === (tab === 'mine') ? 'page' : undefined}
            to={{ search: updateCatalog(catalog, { tab: tab === 'mine' ? 'mine' : '' }).toString() }}>{t(`lessons.${tab}`)}</Link>
        </Button>)}
      </nav>
    </header>
    {catalog.mine ? <Shelf /> : <Explore catalog={catalog} change={change}
      reset={() => set(catalog.list ? { view: 'list' } : {})} />}
  </div>;
}

type Preview = { lessonId: string; activityId?: string };

function Explore(props: FilterProps) {
  const { catalog, change } = props;
  const { api, me } = useLearner();
  const { t } = useTranslation();
  const [preview, show] = useState<Preview>();
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const query = useQuery({
    queryKey: ['learner', me.id, 'lessons', 'catalog', catalog.query, catalog.page],
    queryFn: ({ signal }) => api.page<LessonCatalogItem>('/api/v1/lessons?' + catalog.query, catalog.page, 12, signal),
  });
  const data = query.data;
  function page(index: number) {
    change({ page: index ? String(index + 1) : '' });
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }
  function open(item: Preview, button: HTMLElement) {
    opener.current = button;
    show(item);
  }
  return <>
    <Filters {...props} />
    <div className="my-5 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-semibold" ref={heading} tabIndex={-1} aria-live="polite">
        {query.isPending ? t('lessons.loading') : data && !query.isError ? t('lessons.count', { total: data.total }) : t('lessons.title')}
      </h2>
      <div className="flex gap-1">
        <Button variant={catalog.list ? 'ghost' : 'secondary'} aria-label={t('lessons.grid')}
          size="icon" aria-pressed={!catalog.list} onClick={() => change({ view: '' })}><RiGalleryView2 aria-hidden /></Button>
        <Button variant={catalog.list ? 'secondary' : 'ghost'} aria-label={t('lessons.list')}
          size="icon" aria-pressed={catalog.list} onClick={() => change({ view: 'list' })}><RiListUnordered aria-hidden /></Button>
      </div>
    </div>
    {query.isError ? <RequestError error={query.error} retry={() => void query.refetch()} />
      : !data ? <Skeleton className="h-64" />
      : !data.items.length ? <div className="space-y-4">
        <p role="status">{t(catalog.page ? 'lessons.noPage' : 'lessons.empty')}</p>
        {catalog.page > 0 && <Button onClick={() => page(0)}>{t('lessons.first')}</Button>}
      </div> : <>
        <div className="catalog-items" data-list={catalog.list}>
          {data.items.map(item => <LessonCard key={item.id} item={item} selected={catalog.filters.get('activity')} open={open} />)}
        </div>
        <nav aria-label={t('lessons.pages')} className="my-6 flex flex-wrap items-center justify-center gap-3">
          <Button variant="outline" disabled={catalog.page === 0} onClick={() => page(catalog.page - 1)}>{t('lessons.previous')}</Button>
          <span>{t('lessons.position', { number: data.page + 1, total: Math.ceil(data.total / data.size) })}</span>
          <Button variant="outline" disabled={!data.hasMore} onClick={() => page(catalog.page + 1)}>{t('lessons.next')}</Button>
        </nav>
      </>}
    <Dialog open={!!preview} onOpenChange={value => { if (!value) show(undefined); }}>
      <DialogContent className="sm:max-w-3xl" aria-describedby={undefined}
        onCloseAutoFocus={event => { event.preventDefault(); opener.current?.focus({ preventScroll: true }); }}>
        <DialogTitle>{t('lessons.dialog')}</DialogTitle>
        {preview && <LessonOverview {...preview} preview />}
      </DialogContent>
    </Dialog>
  </>;
}

function LessonCard({ item, selected, open }: { item: LessonCatalogItem; selected: string | null; open: (target: Preview, button: HTMLElement) => void }) {
  const { t, i18n } = useTranslation();
  const [broken, fail] = useState('');
  const Icon = { YOUTUBE: RiYoutubeLine, AUDIO: RiHeadphoneLine, TEXT: RiFileTextLine }[item.sourceType];
  const image = item.imageUrl && /^https?:\/\//i.test(item.imageUrl) && item.imageUrl !== broken ? item.imageUrl : '';
  const selectedId = item.activityItems?.find(mode => mode.activityType === selected)?.id;
  const address = '/lessons/' + item.id + (selectedId ? '?activityId=' + selectedId : '');
  const progress = item.progress;
  const seconds = Math.floor((item.durationMs ?? 0) / 1000);
  return <article className="catalog-card" aria-label={item.title}>
    <div className="catalog-art" data-kind={item.sourceType}>
      {image ? <img loading="lazy" referrerPolicy="no-referrer" alt="" src={image} onError={() => fail(image)} />
        : <Icon aria-hidden size={36} />}
      {seconds > 0 && <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,'0')}</span>}
    </div>
    <div className="catalog-copy">
      <p className="text-sm font-medium text-muted">{[item.cefr !== 'UNKNOWN' && item.cefr, t(`lessons.source.${item.sourceType}`),
        item.channelTitle, item.sentenceCount > 0 && t('lessons.sentences', { count: item.sentenceCount })].filter(Boolean).join(' · ')}</p>
      <h3 className="text-lg font-bold leading-snug">
        {item.locked ? item.title : <Link className="hover:text-primary hover:underline" data-focus-key={'lesson-' + item.id}
          state={{ fromCatalog: true }} to={address}>{item.title}</Link>}
      </h3>
      {item.description && <p className="line-clamp-2 text-sm text-muted">{item.description}</p>}
      {item.categories.length > 0 && <p className="text-sm text-muted">
        {item.categories.map(category => categoryName(category, i18n.language)).join(' · ')}</p>}
      {item.locked ? <div className="flex flex-wrap items-center gap-2">
        <RiLockLine aria-hidden size={18} />
        <span>{item.requiredFeatureKey === 'lesson.plus-lessons' ? 'Plus' : t('lessons.locked')}</span>
        <Button asChild variant="outline"><Link to="/account/entitlements">{t('lessons.plan')}</Link></Button>
      </div> : <>
        <div className="flex flex-wrap items-center gap-1 text-sm font-medium text-primary">
          <span>{t(`lessons.progress.${progress.status}`)}</span>
          {progress.totalPracticeActivities > 0 && <span> · {progress.completedActivities}/{progress.totalPracticeActivities}</span>}
        </div>
        <div className="flex flex-wrap gap-1">
          {item.activityItems?.map(mode => <Button key={mode.id} variant="ghost"
            data-focus-key={'activity-' + mode.id} onClick={event => open({ lessonId: item.id, activityId: mode.id }, event.currentTarget)}>
            {t(`lessons.mode.${mode.activityType}`)}
          </Button>)}
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-2">
          <Button variant="outline" data-focus-key={'preview-' + item.id}
            onClick={event => open({ lessonId: item.id, activityId: selectedId }, event.currentTarget)}>{t('lessons.preview')}</Button>
          <SaveLesson lessonId={item.id} />
        </div>
      </>}
    </div>
  </article>;
}
