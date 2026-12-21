import { RiFilterLine, RiFilterOffLine, RiSearchLine, RiStarLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { activityOptions, categoryName, filterKeys, levelOptions, loadFavorite, sourceOptions,
  type Catalog, type Filter, type Update } from './catalog';
import type { LessonCategoryFilter, LessonChannelFilter } from './types';

export type FilterProps = {
  catalog: Catalog;
  change: (values: Update, replace?: boolean) => void;
  reset: () => void;
};

function useOptions<T>(name: string) {
  const { me, api } = useLearner();
  return useQuery({
    queryKey: ['learner', me.id, 'lessons', name],
    staleTime: 60000,
    queryFn: ({ signal }) => api.request<T[]>('/api/v1/lessons/' + name, { signal }),
  });
}

function Search({ catalog, change }: Pick<FilterProps, 'catalog' | 'change'>) {
  const { t } = useTranslation();
  const [text, setText] = useState(catalog.term);
  const [prior, setPrior] = useState(catalog.term);
  const [composing, setComposing] = useState(false);
  if (prior !== catalog.term) {
    setPrior(catalog.term);
    setText(catalog.term);
  }
  useEffect(() => {
    if (composing || text.trim() === catalog.term) return;
    const timer = setTimeout(() => change({ q: text.trim() }, true), 300);
    return () => clearTimeout(timer);
  }, [text, composing, catalog.term, change]);
  return <form role="search" className="flex gap-2" onSubmit={event => {
    event.preventDefault();
    if (!composing && text.trim() !== catalog.term) change({ q: text.trim() });
  }}>
    <Input type="search" maxLength={200} autoComplete="off" value={text}
      aria-label={t('lessons.search')} placeholder={t('lessons.placeholder')}
      onChange={event => setText(event.target.value)}
      onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} />
    <Button size="icon" aria-label={t('lessons.search')}><RiSearchLine aria-hidden /></Button>
  </form>;
}

export function Filters({ catalog, change, reset }: FilterProps) {
  const { t, i18n } = useTranslation();
  const { me } = useLearner();
  const key = 'lyreo.learner.catalog.' + me.id;
  const [favorite, setFavorite] = useState(() => loadFavorite(key));
  const [expanded, expand] = useState(false);
  const [failed, setFailed] = useState(false);
  const categories = useOptions<LessonCategoryFilter>('categories');
  const channels = useOptions<LessonChannelFilter>('channels');
  function save(value: string) {
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      setFailed(false);
      setFavorite(value);
    } catch { setFailed(true); }
  }
  const options: Record<Filter, [string, string][]> = {
    cefr: levelOptions.map(option => [option, option]),
    activity: activityOptions.map(option => [option, t(`lessons.mode.${option}`)]),
    sourceType: sourceOptions.map(option => [option, t(`lessons.source.${option}`)]),
    channelId: (channels.data ?? []).map(item => [item.channelId, item.title + ' (' + item.lessonCount + ')']),
    categoryId: (categories.data ?? []).map(item => [item.id, categoryName(item, i18n.language) + ' (' + item.lessonCount + ')']),
  };
  return <section className="lesson-filters space-y-4">
    <Search catalog={catalog} change={change} />
    <Button className="filter-toggle" aria-controls="filter-options" aria-expanded={expanded}
      variant="outline" onClick={() => expand(!expanded)}><RiFilterLine aria-hidden />
      {t('lessons.filters')} {catalog.filters.size > 0 && '(' + catalog.filters.size + ')'}
    </Button>
    <div id="filter-options" className="space-y-4" data-expanded={expanded}>
    <div className="filter-fields">
      {filterKeys.map(name => {
        const value = catalog.filters.get(name) ?? '';
        return <label key={name} className="grid min-w-0 gap-2 text-sm font-semibold">{t(`lessons.${name}`)}
          <select value={value} onChange={event => change({ [name]: event.target.value })}>
            <option value="">{t('lessons.any')}</option>
            {value && !options[name].some(([id]) => value === id) &&
              <option value={value}>{t('lessons.unknown')}</option>}
            {options[name].map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>;
      })}
    </div>
    {categories.isError && <RequestError error={categories.error} retry={() => void categories.refetch()} />}
    {channels.isError && <RequestError error={channels.error} retry={() => void channels.refetch()} />}
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="ghost" onClick={reset} disabled={!catalog.query && !catalog.page}>
        <RiFilterOffLine aria-hidden />{t('lessons.clear')}
      </Button>
      {catalog.filters.size > 0 && favorite !== catalog.filters.toString() &&
        <Button variant="outline" onClick={() => save(catalog.filters.toString())} title={t('lessons.saveHelp')}>
          <RiStarLine aria-hidden />{t('lessons.save')}
        </Button>}
      {!!favorite && <>
        {favorite !== catalog.filters.toString() && <Button variant="outline" onClick={() => {
          const stored = new URLSearchParams(favorite);
          change(Object.fromEntries(filterKeys.map(name => [name, stored.get(name) ?? ''])));
        }}>{t('lessons.apply')}</Button>}
        <Button variant="ghost" onClick={() => save('')}>{t('lessons.forget')}</Button>
      </>}
    </div>
    </div>
    {failed && <p role="alert">{t('lessons.storage')}</p>}
  </section>;
}
