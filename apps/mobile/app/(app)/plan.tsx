import { CheckCircle2, LockKeyhole } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQueryOnline } from '@/api/use-query-online';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Icon } from '@/components/ui/icon';
import { ListSection } from '@/components/ui/list-section';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { useEntitlements, type FeatureAccess } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

function formatUtc(value: string | null, formatter: Intl.DateTimeFormat) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? formatter.format(timestamp) : null;
}

const validCount = (value: number | null): value is number =>
  value != null && Number.isSafeInteger(value) && value >= 0;

function FeatureRow({ feature, first, date }: {
  feature: FeatureAccess; first: boolean; date: Intl.DateTimeFormat;
}) {
  const { t } = useTranslation('mobile');
  const { limit, used, remaining, lockReason } = feature;
  const metered = validCount(limit) && validCount(used);
  const usage = metered ? t('entitlement.usageCount', { used, limit }) : null;
  const reset = formatUtc(feature.resetAt, date);
  const available = feature.granted && !lockReason;
  const status = lockReason
    ? t(`plan.locks.${lockReason}`, { defaultValue: t('plan.locks.FEATURE_UNAVAILABLE') })
    : t(available ? 'plan.available' : 'plan.locks.FEATURE_UNAVAILABLE');
  return (
    <View className={cn('gap-1.5 px-3.5 py-3', !first && 'border-t border-border')}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="min-w-[136px] flex-1 font-semibold">{t(`plan.features.${feature.featureKey.replaceAll('.', '_')}`, {
          defaultValue: t('plan.otherFeature'),
        })}</Text>
        <View className="max-w-full flex-row items-center gap-1">
          <Icon icon={available ? CheckCircle2 : LockKeyhole} tone={available ? 'success' : 'muted'} size="inline" />
          <Text variant="caption" className={cn('shrink font-medium', available && 'text-success')}>{status}</Text>
        </View>
      </View>
      {usage || validCount(remaining) ? (
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          {usage ? <Text variant="caption" numeric>{usage}</Text> : null}
          {validCount(remaining) ? <Text variant="caption" numeric>{t('plan.remaining', { count: remaining })}</Text> : null}
        </View>
      ) : null}
      {metered && limit > 0 && usage ? <ProgressBar className="h-1.5"
        tone={remaining === 0 || used >= limit ? 'warning' : 'primary'}
        value={100 * used / limit} accessibilityLabel={usage} /> : null}
      {reset ? <Text variant="caption">{t('plan.resetsUtc', { date: reset })}</Text> : null}
    </View>
  );
}

export default function PlanScreen() {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const online = useQueryOnline();
  const { entitlements, validUntil, features, isError, isPaused, isFetching, refetch } =
    useEntitlements({ refetchOnReconnect: 'always' });
  const offline = !online || isPaused;
  const retry = () => void refetch({ cancelRefetch: false });
  const date = useMemo(() => new Intl.DateTimeFormat(i18n.resolvedLanguage, {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC',
  }), [i18n.resolvedLanguage]);
  const expiry = formatUtc(validUntil, date);
  const tier = entitlements?.tier;
  const groups = [
    { title: t('plan.quotas'), features: features.filter(f => validCount(f.limit)) },
    { title: t('plan.access'), features: features.filter(f => !validCount(f.limit)) },
  ];
  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('plan.title')}
        action={tier === 'PLUS' || tier === 'FREE' ? <PlanBadge plan={tier} /> : null} />
      {entitlements ? <>
        {offline || isError ? <AlertBanner tone="warning" message={t('plan.stale')}
          actionLabel={offline ? undefined : t('common:actions.retry')} onAction={retry} />
          : isFetching ? <Text variant="caption">{t('plan.refreshing')}</Text> : null}
        {expiry ? <Text variant="caption">{t('plan.validUntil', { date: expiry })}</Text> : null}
        {!features.length ? <EmptyState title={t('plan.noFeatures')} /> : null}
        {groups.map(group => group.features.length ? (
          <ListSection key={group.title} title={group.title}>
            {group.features.map((feature, index) => <FeatureRow key={feature.featureKey}
              feature={feature} first={index === 0} date={date} />)}
          </ListSection>
        ) : null)}
      </> : offline ? <AlertBanner tone="warning" message={t('plan.offline')} />
        : isError ? <ErrorState onRetry={retry} /> : <Skeleton className="h-32 w-full" />}
    </Screen>
  );
}
