import { RiArrowRightLine, RiCalendarCheckLine, RiCloseLine, RiGoogleFill, RiLogoutBoxLine, RiRefreshLine, RiShieldCheckLine } from '@remixicon/react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { changeLocale, i18n } from '@/i18n';
import { normalizeLocale } from '@lyreo/i18n';
import { Skeleton } from '@/components/ui/skeleton';
import studying from '../../../mobile/assets/mascot/coffee-study.webp';
import disconnected from '../../../mobile/assets/mascot/network-error.webp';
import type { OnboardingInput } from '@/onboarding';
import { destination } from './destination';
import type { Learner } from './profile';
import { login, logout, retryProfile, savePlan, useSession } from './session';

const Onboarding = lazy(async () => ({ default: (await import('@/onboarding')).Onboarding }));

function Pending({ redirect = false }: { redirect?: boolean }) {
  const { t } = useTranslation();
  return <section role="status">
    <h1>{redirect ? t('auth.redirecting') : t('auth.loading')}</h1>
    <Skeleton className="mt-6 h-48" />
  </section>;
}

function Welcome({ path }: { path: string }) {
  const { t } = useTranslation(['learner', 'common']);
  const session = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const reason = session.status === 'guest' && session.reason;
  const closePath = location.pathname === '/login' ? '/' : '/help';
  return <Dialog defaultOpen onOpenChange={open => { if (!open) navigate(closePath); }}>
    <DialogContent className="auth-dialog sm:max-w-lg" showCloseButton={false}>
      <button type="button" className="absolute top-3 right-3 inline-flex size-10 items-center justify-center rounded-full text-muted hover:bg-muted-surface" onClick={() => navigate(closePath)} aria-label={t('common:actions.close')}>
        <RiCloseLine aria-hidden />
      </button>
      <div className="grid gap-5 sm:grid-cols-[7rem_1fr] sm:items-center">
        <img className="mx-auto size-28 object-contain" src={studying} alt="" />
        <div>
          <p className="eyebrow mb-2"><RiShieldCheckLine aria-hidden />{t('auth.secure')}</p>
          <DialogTitle className="text-2xl">{t('auth.dialogTitle')}</DialogTitle>
          <DialogDescription className="mt-2 text-base">{t('auth.hint')}</DialogDescription>
        </div>
      </div>
      {reason && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-danger">{t(`auth.${reason}`)}</p>}
      <div className="grid gap-3">
        <Button size="lg" onClick={() => void login(path)}>{t('auth.login')}<RiArrowRightLine aria-hidden /></Button>
        <Button size="lg" variant="outline" onClick={() => void login(path, 'register')}>{t('auth.register')}</Button>
        <Button size="lg" variant="secondary" onClick={() => void login(path, 'google')}><RiGoogleFill aria-hidden />{t('auth.google')}</Button>
      </div>
      <p className="flex items-start gap-2 text-sm text-muted"><RiShieldCheckLine className="mt-0.5 shrink-0" aria-hidden />{t('auth.secureNote')}</p>
      <label className="flex items-center gap-2 text-sm text-muted">
        <span>{t('language')}</span>
        <select aria-label={t('language')} className="min-h-10 rounded-lg border border-border bg-surface px-2" value={i18n.language}
          onChange={event => changeLocale(normalizeLocale(event.target.value))}>
          <option lang="en" value="en">English</option>
          <option lang="vi" value="vi">Tiếng Việt</option>
        </select>
      </label>
    </DialogContent>
  </Dialog>;
}

export function SessionGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const { t } = useTranslation(['learner', 'common']);
  switch (session.status) {
    case 'loading': case 'redirecting':
      return <Pending redirect={session.status === 'redirecting'} />;
    case 'failed': case 'denied':
      return <section className="illustrated">
        <img className="mascot" src={disconnected} alt="" />
        <div>
          <div role="alert">
            <h1>{session.status === 'denied' ? t('auth.denied') : t('auth.failed')}</h1>
            <p className="hint">{session.status === 'denied' ? t('auth.deniedHint') : t('auth.failedHint')}</p>
          </div>
          <div className="mt-7 flex flex-wrap gap-3">
            {session.status === 'failed' && <Button onClick={() => void retryProfile()}>
              <RiRefreshLine aria-hidden />{t('common:actions.retry')}
            </Button>}
            <Button variant="outline" onClick={() => void logout()}><RiLogoutBoxLine aria-hidden />{t('auth.logout')}</Button>
          </div>
        </div>
      </section>;
    case 'setup':
      return <Suspense fallback={<Pending />}>
        <Onboarding key={session.account.me.id} onSave={input => savePlan(session.account, input)} />
      </Suspense>;
    default:
      return children;
  }
}

export function Protected() {
  const session = useSession();
  const { pathname, search, hash } = useLocation();
  if (session.status !== 'ready') return <Welcome path={pathname + search + hash} />;
  return <Outlet context={session.account} />;
}

export function Login() {
  const { search } = useLocation();
  const path = destination(new URLSearchParams(search).get('returnTo'));
  return useSession().status === 'ready' ? <Navigate replace to={path} /> : <Welcome path={path} />;
}

export function useLearner() { return useOutletContext<Learner>(); }

export function StudyPlan() {
  const { t } = useTranslation();
  const { profile, me } = useLearner();
  const name = profile.displayName || me.displayName;
  const goal = profile.goal as OnboardingInput['goal'];
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="illustrated">
    <title>{t('auth.plan') + ' · Lyreo'}</title>
    <img className="mascot" src={studying} alt="" />
    <div className="min-w-0 wrap-anywhere">
      <p className="eyebrow"><RiCalendarCheckLine aria-hidden />{name ? t('auth.name', { name }) : t('auth.profile')}</p>
      <h1 tabIndex={-1} ref={heading} className="outline-none">{t('auth.plan')}</h1>
      <dl className="mt-6 grid gap-4">
        <div><dt className="text-sm text-muted">{t('auth.goal')}</dt><dd className="font-semibold">
          {profile.toeicTargetScore && goal === 'TOEIC' ? t('onboarding.target', { score: profile.toeicTargetScore })
            : t(`onboarding.goals.${goal}`, { defaultValue: profile.goal })}</dd></div>
        <div><dt className="text-sm text-muted">{t('auth.level')}</dt><dd className="font-semibold">
          {profile.currentLevel === 'UNKNOWN' ? t('onboarding.levels.UNKNOWN') : profile.currentLevel}</dd></div>
        <div><dt className="text-sm text-muted">{t('auth.daily')}</dt>
          <dd className="font-semibold">{t('auth.minutes', { minutes: profile.dailyMinutes })}</dd></div>
      </dl>
      <div className="mt-8 grid gap-3 sm:grid-cols-2"><Link className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 font-semibold text-primary-foreground" to="/lessons">{t('homeActions.lessons')}</Link><Link className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 font-semibold" to="/vocabulary">{t('homeActions.vocabulary')}</Link><Link className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 font-semibold" to="/grammar">{t('homeActions.grammar')}</Link><Link className="inline-flex min-h-11 items-center justify-center rounded-xl border px-4 font-semibold" to="/toeic">{t('homeActions.toeic')}</Link></div>
    </div>
  </section>;
}
