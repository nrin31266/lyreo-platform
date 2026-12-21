import {
  RiStore2Line, RiNotification3Line,
  RiFullscreenExitLine, RiFullscreenLine, RiGlobalLine, RiKeyboardLine, RiMenuFoldLine,
  RiVideoLine, RiBook2Line, RiHeadphoneLine, RiLoginBoxLine, RiLogoutBoxLine, RiBookOpenLine, RiPieChartLine, RiHomeLine, RiMenuLine, RiMenuUnfoldLine, RiPaletteLine, RiSearchLine, RiUser3Line, RiWifiLine, RiBookmarkLine, RiTrophyLine,
} from '@remixicon/react';
import { Command } from 'cmdk';
import { DropdownMenu } from 'radix-ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { normalizeLocale } from '@lyreo/i18n';
import brand from '../../../mobile/assets/brand/wordmark.png';
import symbol from '../../../mobile/assets/brand/symbol.png';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { SessionGate } from '@/auth/gate';
import { useSession, logout } from '@/auth/session';
import { changeLocale } from '@/i18n';
import { RestoreNavigation } from './restore';
import { isStudyRoute, useStudyTimeTracker } from '@/progress/study-time';
import { ProfileDecoration } from '@/personalization/profile-cosmetic';
import { CosmeticThemeSync } from '@/personalization/cosmetics';
import './shell.css';

const publicLinks = [
  { label: 'home', path: '/', icon: RiHomeLine },
  { label: 'nav.display', path: '/settings/display', icon: RiPaletteLine },
  { label: 'nav.shortcuts', path: '/help/shortcuts', icon: RiKeyboardLine },
  { label: 'nav.connection', path: '/help/connection', icon: RiWifiLine },
  { label: 'nav.help', path: '/help', icon: RiBookOpenLine },
] as const;

const learnerLinks = [
  { label: "lessons.title", path: "/lessons", icon: RiVideoLine },
  { label: 'dictionary.title', path: '/dictionary', icon: RiBook2Line },
  { label: 'grammar.title', path: '/grammar', icon: RiBookOpenLine },
  { label: 'toeic.title', path: '/toeic', icon: RiPieChartLine },
  { label: 'vocabularyCollections.title', path: '/vocabulary/collections', icon: RiBookmarkLine },
  { label: 'notebook.title', path: '/notebook', icon: RiBookmarkLine },
  { label: 'request.study', path: '/settings/study', icon: RiBookOpenLine },
  { label: 'media.title', path: '/settings/audio', icon: RiHeadphoneLine },
  { label: 'request.plan', path: '/account/entitlements', icon: RiPieChartLine },
  { label: 'account.title', path: '/account', icon: RiUser3Line },
  { label: 'inbox.title', path: '/notifications', icon: RiNotification3Line },
  { label: 'progress.pageTitle', path: '/progress', icon: RiPieChartLine },
  { label: 'rewardsWeb.title', path: '/rewards', icon: RiTrophyLine },
  { label: 'shop.title', path: '/shop', icon: RiStore2Line },
  { label: 'personalization.title', path: '/personalization', icon: RiPaletteLine },
] as const;

function useDestinations() {
  return useSession().status === 'ready' ? [...publicLinks, ...learnerLinks] : publicLinks;
}

function Navigation({ close }: { close?: () => void }) {
  const { t } = useTranslation();
  const destinations = useDestinations();
  return (
    <nav aria-label={t('nav.label')} className="nav-list">
      {destinations.map(({ path, label, icon: Icon }) => (
        <NavLink key={path} data-focus-key={'nav-' + path} to={path} onClick={close}
          aria-label={t(label)} title={t(label)}>
          <Icon aria-hidden size={21} /><span>{t(label)}</span>
        </NavLink>
      ))}
    </nav>
  );
}

function AccountMenu() {
  const { pathname, search, hash } = useLocation();
  const session = useSession();
  const destinations = useDestinations();
  const account = session.status === 'ready' || session.status === 'setup' ? session.account : undefined;
  const { t } = useTranslation();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <Button className="profile-cosmetic-trigger" aria-label={t('nav.account')} title={t('nav.account')} size="icon" variant="secondary">
          <RiUser3Line aria-hidden />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content className="account-menu" align="end" sideOffset={10}>
          <DropdownMenu.Label>{account?.me.displayName || account?.me.email || t('nav.guest')}{session.status === 'ready' && <ProfileDecoration api={session.account.api} learnerId={session.account.me.id} />}</DropdownMenu.Label>
          <DropdownMenu.Group>
            {destinations.filter(({ path }) => path.startsWith('/settings/') || path.startsWith('/account/') || path === '/help/shortcuts').map(({ label, path, icon: Icon }) => (
              <DropdownMenu.Item key={path} asChild>
                <Link to={path}><Icon size={19} aria-hidden />{t(label)}</Link>
              </DropdownMenu.Item>
            ))}
            {session.status === 'guest' ? pathname !== '/login' && <DropdownMenu.Item asChild>
              <Link to={'/login?returnTo=' + encodeURIComponent(pathname + search + hash)}>
                <RiLoginBoxLine size={19} aria-hidden />{t('auth.login')}
              </Link>
            </DropdownMenu.Item> : session.status !== 'redirecting' && session.status !== 'loading' &&
              <DropdownMenu.Item onSelect={() => void logout()}>
                <RiLogoutBoxLine size={19} aria-hidden />{t('auth.logout')}
              </DropdownMenu.Item>}
          </DropdownMenu.Group>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

function editable(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest('input, textarea, select, [role=textbox], [role=combobox]'));
}

const railKey = 'lyreo.learner.collapsed';

export function Shell() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const session = useSession();
  const { status } = session;
  const location = useLocation();
  useStudyTimeTracker(status === 'ready' ? session.account.api : null,
    status === 'ready' ? session.account.me.id : null, status === 'ready' && isStudyRoute(location.pathname));
  const destinations = useDestinations();
  const navigation = status === 'guest' || status === 'ready';
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [focus, setFocus] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(railKey) === 'true'; } catch { return false; }
  });
  const opener = useRef<HTMLElement | null>(null);
  const focusButton = useRef<HTMLButtonElement>(null);

  function toggleRail() {
    try { localStorage.setItem(railKey, String(!collapsed)); } catch { /* Tab only. */ }
    setCollapsed(!collapsed);
  }

  function openSearch() {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setSearch(true);
  }

  useEffect(() => {
    if (!navigation) return;
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 ||
          editable(event.target) || document.querySelector('[role="dialog"],[role="menu"]')) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === 'k') {
        event.preventDefault();
        openSearch();
      } else if (!event.ctrlKey && !event.metaKey && event.altKey && event.shiftKey && key === 'f') {
        event.preventDefault();
        setFocus(value => !value);
        focusButton.current?.focus();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && key === '?') {
        event.preventDefault();
        void navigate('/help/shortcuts');
      } else if (key === 'escape') setFocus(false);
    }
    document.addEventListener('keydown', shortcut);
    return () => document.removeEventListener('keydown', shortcut);
  }, [navigate, navigation]);

  const focusLabel = t(focus ? 'nav.leaveFocus' : 'nav.focus');
  const railLabel = t(collapsed ? 'nav.expand' : 'nav.collapse');
  const keyHint = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K';
  return (
    <div className="workspace" data-collapsed={collapsed} data-focus={focus || !navigation}>
      {status === 'ready' && <CosmeticThemeSync key={session.account.me.id} api={session.account.api} learnerId={session.account.me.id} />}
      <a className="skip-link" href="#main">{t('nav.skip')}</a>
      <aside className="rail" id="sidebar">
        <Link to="/" className="logo" aria-label={t('home')}>
          <img className="brand" src={collapsed ? symbol : brand} alt="Lyreo" />
        </Link>
        <p>{t('nav.preferences')}</p>
        <Navigation />
      </aside>
      <div className="min-w-0">
        <header className="topbar">
          {!navigation && <img className="brand" src={brand} alt="Lyreo" />}
          {navigation && !focus && <>
            <Button className="rail-button" size="icon" variant="ghost" title={railLabel}
              aria-label={railLabel} aria-controls="sidebar" aria-expanded={!collapsed} onClick={toggleRail}>
              {collapsed ? <RiMenuUnfoldLine aria-hidden /> : <RiMenuFoldLine aria-hidden />}
            </Button>
            <Dialog open={drawer} onOpenChange={setDrawer}>
              <DialogTrigger asChild>
                <Button className="drawer-button" size="icon" variant="ghost" aria-label={t('nav.open')}>
                  <RiMenuLine aria-hidden />
                </Button>
              </DialogTrigger>
              <DialogContent aria-describedby={undefined}>
                <DialogTitle>{t('nav.label')}</DialogTitle>
                <Navigation close={() => setDrawer(false)} />
              </DialogContent>
            </Dialog>
            <button className="command-trigger" onClick={openSearch} aria-label={t('nav.search')}
              aria-keyshortcuts="Control+K Meta+K">
              <RiSearchLine size={19} aria-hidden /><span>{t('nav.search')}</span><kbd>{keyHint}</kbd>
            </button>
          </>}
          <div className="grow" />
          {status === 'ready' && <Button size="icon" variant="ghost" aria-label={t('dictionary.open')}
            title={t('dictionary.open') + ' (Alt+Shift+D)'} aria-keyshortcuts="Alt+Shift+D"
            onClick={() => document.dispatchEvent(new Event('lyreo:lookup'))}><RiBook2Line aria-hidden /></Button>}
          {!focus && <label className="language">
            <RiGlobalLine size={18} aria-hidden />
            <select aria-label={t('language')} value={i18n.language}
              onChange={event => changeLocale(normalizeLocale(event.target.value))}>
              <option lang="en" value="en">English</option>
              <option lang="vi" value="vi">Tiếng Việt</option>
            </select>
          </label>}
          {navigation && <Button variant="ghost" size={focus ? 'default' : 'icon'} ref={focusButton}
            onClick={() => setFocus(!focus)} title={focusLabel} aria-label={focusLabel} aria-pressed={focus}>
            {focus ? <><RiFullscreenExitLine aria-hidden />{focusLabel}</> : <RiFullscreenLine aria-hidden />}
          </Button>}
          {navigation && !focus && <AccountMenu />}
          {status === 'setup' && <Button variant="ghost" size="icon" aria-label={t('auth.logout')}
            title={t('auth.logout')} onClick={() => void logout()}><RiLogoutBoxLine aria-hidden /></Button>}
        </header>
        <RestoreNavigation />
        <main id="main" tabIndex={-1}><SessionGate><Outlet context={session.status === 'ready' ? session.account : undefined} /></SessionGate></main>
      </div>
      <Dialog open={navigation && search} onOpenChange={setSearch}>
        <DialogContent onCloseAutoFocus={event => {
          event.preventDefault();
          opener.current?.focus({ preventScroll: true });
        }}>
          <DialogTitle>{t('nav.search')}</DialogTitle>
          <DialogDescription className="sr-only">{t('nav.placeholder')}</DialogDescription>
          <Command label={t('nav.search')} loop>
            <Command.Input placeholder={t('nav.placeholder')} />
            <Command.List>
              <Command.Empty>{t('nav.empty')}</Command.Empty>
              <Command.Group heading={t('nav.go')}>
                {destinations.map(({ path, label, icon: Icon }) => (
                  <Command.Item key={path} value={t(label)} onSelect={() => {
                    opener.current = null;
                    setSearch(false);
                    void navigate(path);
                  }}>
                    <Icon size={19} aria-hidden />{t(label)}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading={t('nav.actions')}>
                <Command.Item value={focusLabel} onSelect={() => {
                  opener.current = focusButton.current;
                  setSearch(false);
                  setFocus(!focus);
                }}>
                  <RiFullscreenLine size={19} aria-hidden />{focusLabel}
                </Command.Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </div>
  );
}
