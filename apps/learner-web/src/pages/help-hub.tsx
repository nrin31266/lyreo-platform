import { Donation } from "./donation";
import { RiBookOpenLine, RiCheckboxCircleLine, RiFileTextLine, RiHeartLine, RiQuestionLine, RiSearchLine, RiWifiLine } from '@remixicon/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Input } from '@/components/ui/input';

type HelpArticle = { id: string; icon: typeof RiQuestionLine; title: string; body: string; links?: { to: string; label: string }[] };

const articles: HelpArticle[] = [
  { id: 'audio', icon: RiBookOpenLine, title: 'helpHub.audioTitle', body: 'helpHub.audioBody', links: [{ to: '/settings/audio', label: 'helpHub.audioAction' }] },
  { id: 'sync', icon: RiWifiLine, title: 'helpHub.syncTitle', body: 'helpHub.syncBody', links: [{ to: '/help/connection', label: 'helpHub.connectionAction' }] },
  { id: 'quota', icon: RiCheckboxCircleLine, title: 'helpHub.quotaTitle', body: 'helpHub.quotaBody', links: [{ to: '/account/entitlements', label: 'helpHub.entitlementsAction' }] },
  { id: 'shortcuts', icon: RiQuestionLine, title: 'helpHub.shortcutsTitle', body: 'helpHub.shortcutsBody', links: [{ to: '/help/shortcuts', label: 'helpHub.shortcutsAction' }] },
];

export function Component() {
  const { t } = useTranslation();
  const translate = (key: string) => t(key as never);
  const location = useLocation();
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const visible = articles.filter(article => !term || `${translate(article.title)} ${translate(article.body)}`.toLocaleLowerCase().includes(term));
  const section = location.pathname === '/donate' ? 'donate' : location.pathname === '/about' ? 'about' : location.pathname === '/updates' ? 'updates' : 'help';
  const heading = section === 'donate' ? t('helpHub.donateTitle') : section === 'about' ? t('helpHub.aboutTitle') : section === 'updates' ? t('helpHub.updatesTitle') : t('helpHub.title');
  return <main className="mx-auto max-w-5xl space-y-8 p-6">
    <title>{`${heading} · Lyreo`}</title>
    <header className="page-heading">
      <p className="eyebrow">{t('helpHub.eyebrow')}</p>
      <h1>{heading}</h1>
      <p>{section === 'help' ? t('helpHub.subtitle') : section === 'donate' ? t('helpHub.donateSubtitle') : section === 'about' ? t('helpHub.aboutSubtitle') : t('helpHub.updatesSubtitle')}</p>
    </header>
    <nav className="flex flex-wrap gap-2" aria-label={t('helpHub.sections')}>
      {(['help', 'updates', 'about', 'donate'] as const).map(item => <Link key={item} className={`min-h-11 rounded-xl border px-4 py-2 font-semibold ${section === item ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`} to={item === 'help' ? '/help' : `/${item}`}>{t(`helpHub.nav.${item}`)}</Link>)}
    </nav>
    {section === 'help' && <>
      <div className="flex items-center gap-3 rounded-xl border border-border bg-surface px-4 py-2">
        <RiSearchLine aria-hidden size={19} /><Input type="search" aria-label={t('helpHub.search')} placeholder={t('helpHub.searchPlaceholder')} value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      <div className="grid gap-4 md:grid-cols-2" aria-live="polite">
        {visible.map(article => { const Icon = article.icon; return <article key={article.id} className="rounded-2xl border border-border bg-surface p-5"><Icon aria-hidden className="text-primary" size={24} /><h2 className="mt-3 text-lg font-semibold">{translate(article.title)}</h2><p className="mt-2 text-muted">{translate(article.body)}</p>{article.links?.map(link => <Link key={link.to} className="mt-4 inline-block font-semibold text-primary underline" to={link.to}>{translate(link.label)}</Link>)}</article>; })}
      </div>
      {!visible.length && <p role="status" className="rounded-xl border border-border p-6 text-muted">{t('helpHub.noResults')}</p>}
      <div className="rounded-2xl border border-border bg-muted-surface p-5"><h2 className="font-semibold">{t('helpHub.reportTitle')}</h2><p className="mt-2 text-muted">{t('helpHub.reportBody')}</p><Link className="mt-3 inline-block font-semibold text-primary underline" to="/feedback">{t('helpHub.reportAction')}</Link></div>
    </>}
    {section === 'updates' && <section className="space-y-4"><article className="rounded-2xl border border-border bg-surface p-5"><RiFileTextLine aria-hidden className="text-primary" size={24} /><h2 className="mt-3 text-lg font-semibold">{t('helpHub.versionTitle')}</h2><p className="mt-2 text-muted">{t('helpHub.versionBody')}</p></article><p className="text-sm text-muted">{t('helpHub.updatesSource')}</p></section>}
    {section === 'about' && <section className="rounded-2xl border border-border bg-surface p-5"><RiBookOpenLine aria-hidden className="text-primary" size={24} /><h2 className="mt-3 text-lg font-semibold">{t('helpHub.aboutHeading')}</h2><p className="mt-2 text-muted">{t('helpHub.aboutBody')}</p></section>}
    {section === 'donate' && <section className="rounded-2xl border border-border bg-surface p-5"><RiHeartLine aria-hidden className="text-primary" size={24} /><Donation /></section>}
  </main>;
}
