import { RiArrowLeftLine } from '@remixicon/react';
import { useTranslation } from 'react-i18next';
import { Link, type RouteObject } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Login, Protected } from './auth/gate';
import { LookupLayout } from './lexicon/layer';
import { Shell } from './navigation/shell';
import disconnected from '../../mobile/assets/mascot/network-error.webp';
import explorer from '../../mobile/assets/mascot/explorer.webp';

function Failure() {
  const { t } = useTranslation();
  return (
    <main id="main" className="illustrated status-page">
      <img className="mascot" src={disconnected} alt="" />
      <div role="alert">
        <h1>{t('nav.error')}</h1>
        <p className="hint">{t('nav.errorHint')}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>{t('nav.reload')}</Button>
      </div>
    </main>
  );
}

function Loading() {
  const { t } = useTranslation(['learner', 'common']);
  return <main id="main" role="status" aria-label={t('common:status.loading')}>
    <Skeleton className="h-12 w-1/2" />
    <Skeleton className="mt-6 h-48" />
  </main>;
}

function Missing() {
  const { t } = useTranslation();
  return (
    <section className="illustrated status-page">
      <title>{`${t('missing.title')} · Lyreo`}</title>
      <img className="mascot" src={explorer} alt="" />
      <div>
        <p className="eyebrow">404</p>
        <h1>{t('missing.title')}</h1>
        <p className="hint">{t('missing.hint')}</p>
        <Button className="mt-7" asChild><Link to="/"><RiArrowLeftLine size={19} aria-hidden />{t('missing.back')}</Link></Button>
      </div>
    </section>
  );
}

export const routes: RouteObject[] = [{
  Component: Shell,
  HydrateFallback: Loading,
  ErrorBoundary: Failure,
  children: [{ Component: LookupLayout, children: [
    { path: 'login', Component: Login },
    { Component: Protected, children: [
      { index: true, lazy: () => import('./home') },
      { path: 'lessons', lazy: () => import('./lessons') },
      { path: 'lessons/create', lazy: () => import('./lessons/personal') },
      { path: 'lessons/personal/:lessonId', lazy: () => import('./lessons/progress') },
      { path: 'lessons/:lessonId', lazy: () => import('./lessons/detail') },
      { path: 'lessons/:lessonId/activities/:activityId', lazy: () => import('./lessons/studio') },
      { path: 'dictionary', lazy: () => import('./lexicon') },
      { path: 'vocabulary', lazy: () => import('./vocabulary/study') },
      { path: 'vocabulary/practice', lazy: () => import('./vocabulary/practice') },
      { path: 'vocabulary/collections', lazy: () => import('./vocabulary/collections') },
      { path: 'notebook', lazy: () => import('./notebook') },
      { path: 'grammar', lazy: () => import('./grammar') },
      { path: 'toeic', lazy: () => import('./toeic') },
      { path: 'toeic/history', lazy: () => import('./toeic') },
      { path: 'settings/study', lazy: async () => ({ Component: (await import('./preferences')).Component }) },
      { path: 'settings/audio', lazy: () => import('./media') },
      { path: 'account/entitlements', lazy: async () => ({ Component: (await import('./entitlements')).Component }) },
      { path: 'account', lazy: () => import('./account') },
      { path: 'progress', lazy: () => import('./progress') },
      { path: 'rewards', lazy: () => import('./rewards') },
      { path: 'feedback/:ticketId?', lazy: () => import('./pages/feedback') },
      { path: 'notifications', lazy: () => import('./pages/inbox') },
      { path: 'shop', lazy: () => import('./shop') },
      { path: 'personalization', lazy: () => import('./personalization') },
    ] },
    { path: 'settings/display', lazy: async () => ({ Component: (await import('./pages/display')).Display }) },
    { path: 'help', lazy: () => import('./pages/help-hub') },
    { path: 'about', lazy: () => import('./pages/help-hub') },
    { path: 'updates', lazy: () => import('./pages/help-hub') },
    { path: 'donate', lazy: () => import('./pages/help-hub') },
    { path: 'help/shortcuts', lazy: async () => ({ Component: (await import('./pages/shortcuts')).Shortcuts }) },
    { path: 'help/connection', lazy: () => import('./pages/connection-page') },
    { path: '*', Component: Missing },
  ] }],
}];
