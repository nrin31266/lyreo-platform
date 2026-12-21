import { RiCheckLine, RiLockLine, RiRefreshLine } from '@remixicon/react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { HttpError } from '@/api/client';
import { RequestError } from '@/api/request-error';
import { useLearner } from '@/auth/gate';
import { Button } from '@/components/ui/button';
import { Empty, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';

// Only show capabilities supported on Learner Web.
const labels = {
  'vocabulary.saved-cards': 'cards',
  'vocabulary.plus-packs': 'packs',
  'speech.shadowing': 'shadowing',
  'lesson.youtube.create': 'youtube',
  'lesson.plus-lessons': 'lessons',
  'toeic.full-access': 'toeic',
  'grammar.advanced': 'grammar',
  'speaking.roleplay': 'roleplay',
} as const;

export type FeatureAccess = {
  featureKey: keyof typeof labels;
  granted: boolean;
  limitType: 'GRANT' | 'CAPACITY' | 'PERIOD_USAGE';
  limit: number | null;
  used: number | null;
  remaining: number | null;
  resetAt: string | null;
  lockReason: 'FEATURE_UNAVAILABLE' | 'FEATURE_GRANT_REQUIRED' | 'QUOTA_EXCEEDED' | null;
};

type Plan = {
  learnerId: string;
  tier: 'FREE' | 'PLUS';
  validUntil: string | null;
  entitlements: FeatureAccess[];
};

export function useEntitlements() {
  const { api, me } = useLearner();
  return useQuery({
    queryKey: ['learner', me.id, 'entitlements'],
    queryFn: async ({ signal }) => {
      const plan = await api.request<Plan>('/api/v1/entitlements', { signal });
      if (plan?.learnerId !== me.id) throw new HttpError(403);
      if (!Array.isArray(plan.entitlements) || (plan.tier !== 'FREE' && plan.tier !== 'PLUS')) {
        throw new HttpError(502);
      }
      const entitlements = plan.entitlements.filter(item => Object.hasOwn(labels, item.featureKey));
      const invalidTime = (value: string | null) => value != null && !Number.isFinite(Date.parse(value));
      if (invalidTime(plan.validUntil) || entitlements.some(item =>
        typeof item.granted !== 'boolean' || invalidTime(item.resetAt) ||
        [item.limit, item.used, item.remaining].some(n => n != null && (!Number.isSafeInteger(n) || n < 0))
      )) throw new HttpError(502);
      return { ...plan, entitlements };
    },
  });
}

function dateLabel(timestamp: string, locale: string) {
  return new Date(timestamp).toLocaleString(locale, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
  });
}

function status(feature: FeatureAccess) {
  switch (feature.lockReason) {
    case 'FEATURE_GRANT_REQUIRED': return 'grant';
    case 'QUOTA_EXCEEDED': return feature.limitType === 'CAPACITY' ? 'full' : 'quota';
    case null: return feature.granted ? 'available' : 'unavailable';
  }
  return 'unavailable';
}

export function FeatureAccessDetails({ feature }: { feature: FeatureAccess }) {
  const { t, i18n } = useTranslation();
  const { limit, used, remaining, resetAt } = feature;
  const state = status(feature);
  const locked = state !== 'available';
  const Icon = locked ? RiLockLine : RiCheckLine;
  const format = (value: number) => value.toLocaleString(i18n.language);
  const label = t(`entitlements.features.${labels[feature.featureKey]}`);
  return <div className="space-y-3 py-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{label}</h3>
      {(locked || limit == null) && <span className={`inline-flex items-center gap-1.5 text-sm ${locked ? 'text-muted' : 'text-success'}`}>
        <Icon aria-hidden size={17} />{t(`entitlements.${state}`)}
      </span>}
    </div>
    {limit != null && <div className="grid gap-2 text-sm tabular-nums">
      <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
        <span className="text-muted">{used == null
          ? t('entitlements.limit', { limit: format(limit) })
          : t('entitlements.used', { used: format(used), limit: format(limit) })}</span>
        {remaining != null && <strong>{t('entitlements.remaining', { remaining: format(remaining) })}</strong>}
      </div>
      {used != null && limit > 0 && <progress
        className="h-2 w-full accent-primary" aria-label={label} value={Math.min(used, limit)} max={limit}
      />}
    </div>}
    {resetAt && <p className="text-sm text-muted">
      <time dateTime={resetAt}>{t('entitlements.reset', { date: dateLabel(resetAt, i18n.language) })}</time>
    </p>}
  </div>;
}

export function Component() {
  const { t, i18n } = useTranslation();
  const { data, error, isFetching, refetch } = useEntitlements();
  const refresh = () => void refetch();
  const title = t('request.plan');
  return <section className="mx-auto max-w-5xl">
    <title>{title + ' · Lyreo'}</title>
    <header className="page-heading flex flex-wrap items-center justify-between gap-4">
      <h1>{title}</h1>
      {data && !error && <Button variant="outline" disabled={isFetching} onClick={refresh}>
        <RiRefreshLine aria-hidden className={isFetching ? 'animate-spin' : ''} />
        {t('entitlements.refresh')}
      </Button>}
    </header>
    {error ? <RequestError error={error} retry={refresh} /> : !data ?
      <div role="status">
        <span className="sr-only">{t('entitlements.loading')}</span>
        <Skeleton className="h-64" />
      </div> :
      <div aria-busy={isFetching}>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-accent px-5 py-4 text-accent-foreground">
          <strong className="text-lg">{t(data.tier === 'PLUS' ? 'entitlements.plus' : 'entitlements.free')}</strong>
          {data.validUntil && <time dateTime={data.validUntil} className="text-sm">
            {t('entitlements.expiry', { date: dateLabel(data.validUntil, i18n.language) })}
          </time>}
        </div>
        {!data.entitlements.length && <Empty><EmptyTitle>{t('entitlements.empty')}</EmptyTitle></Empty>}
        <div className="mt-6 grid items-start gap-6 [grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))]">
          {(['usage', 'access'] as const).map(group => {
            const entries = data.entitlements.filter(f => group === 'usage' ? f.limitType !== 'GRANT' : f.limitType === 'GRANT');
            if (!entries.length) return null;
            return <section key={group} className="rounded-2xl border border-border bg-surface px-5 pt-5">
              <h2 className="text-lg font-bold">{t(`entitlements.${group}`)}</h2>
              <div className="divide-y divide-border">
                {entries.map(feature => <FeatureAccessDetails key={feature.featureKey} feature={feature} />)}
              </div>
            </section>;
          })}
        </div>
      </div>}
  </section>;
}
