import { RiArrowRightLine, RiCalendarCheckLine, RiLogoutBoxLine, RiRefreshLine } from '@remixicon/react';
import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Navigate, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { Button } from '@/components/ui/button';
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
  const { t } = useTranslation();
  const session = useSession();
  const reason = session.status === 'guest' && session.reason;
  return <section className="illustrated">
    <title>{t('auth.login') + ' · Lyreo'}</title>
    <img className="mascot" src={studying} alt="" />
    <div>
      <h1>{t('auth.title')}</h1>
      <p className="hint">{t('auth.hint')}</p>
      {reason && <p role="alert" className="mt-4 text-danger">{t(`auth.${reason}`)}</p>}
      <div className="mt-7 flex flex-wrap gap-3">
        <Button size="lg" onClick={() => void login(path)}>{t('auth.login')}<RiArrowRightLine aria-hidden /></Button>
        <Button size="lg" variant="outline" onClick={() => void login(path, 'register')}>{t('auth.register')}</Button>
      </div>
    </div>
  </section>;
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
