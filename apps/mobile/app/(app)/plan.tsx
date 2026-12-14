import { CheckCircle2, Crown, LockKeyhole, Shield } from 'lucide-react-native';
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
import { useEntitlements, type FeatureAccess } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

function formatDate(value: string | null, formatter: Intl.DateTimeFormat) {
  const timestamp = value ? Date.parse(value) : NaN;
  return Number.isFinite(timestamp) ? formatter.format(timestamp) : null;
}

const validCount = (value: number | null): value is number =>
  value != null && Number.isSafeInteger(value) && value >= 0;

function FeatureRow({
  feature,
  first,
  date,
}: {
  feature: FeatureAccess;
  first: boolean;
  date: Intl.DateTimeFormat;
}) {
  const { t } = useTranslation('mobile');
  const { limit, used, remaining, lockReason } = feature;
  const metered = validCount(limit) && validCount(used);
  const usage = metered ? `${used} / ${limit}` : null;
  const reset = formatDate(feature.resetAt, date);
  const available = feature.granted && !lockReason;
  const status = lockReason
    ? t(`plan.locks.${lockReason}`, { defaultValue: t('plan.locks.FEATURE_UNAVAILABLE') })
    : t(available ? 'plan.available' : 'plan.locks.FEATURE_UNAVAILABLE');

  return (
    <View className={cn('gap-2 px-4 py-3', !first && 'border-t border-border/60')}>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="min-w-[136px] flex-1 font-medium">
          {t(`plan.features.${feature.featureKey.replaceAll('.', '_')}`, {
            defaultValue: t('plan.otherFeature'),
          })}
        </Text>
        <View className="max-w-full flex-row items-center gap-1.5">
          {usage ? (
            <Text variant="caption" className="font-semibold text-foreground" numeric>{usage}</Text>
          ) : null}
          <Icon icon={available ? CheckCircle2 : LockKeyhole} tone={available ? 'success' : 'muted'} size="inline" />
          <Text variant="caption" className={cn('shrink font-medium', available ? 'text-success' : 'text-muted-foreground')}>
            {status}
          </Text>
        </View>
      </View>
      {metered && limit > 0 && usage ? (
        <ProgressBar
          className="h-1.5"
          tone={remaining === 0 || used >= limit ? 'warning' : 'primary'}
          value={100 * used / limit}
          accessibilityLabel={usage}
        />
      ) : null}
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
  const date = useMemo(
    () => new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }),
    [i18n.resolvedLanguage],
  );
  const expiry = formatDate(validUntil, date);
  const tier = entitlements?.tier;
  const knownTier = tier === 'PLUS' || tier === 'FREE';
  const quotas = features.filter((f) => validCount(f.limit));
  const access = features.filter((f) => !validCount(f.limit));
  const sections = [
    ...(quotas.length ? [{ title: t('plan.quotas'), features: quotas }] : []),
    ...(access.length ? [{ title: t('plan.access'), features: access }] : []),
  ];

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('plan.title')} />
      {entitlements ? (
        <>
          {offline || isError ? (
            <AlertBanner
              tone="warning"
              message={t('plan.stale')}
              actionLabel={offline ? undefined : t('common:actions.retry')}
              onAction={retry}
            />
          ) : isFetching ? (
            <Text variant="caption">{t('plan.refreshing')}</Text>
          ) : null}

          {knownTier || expiry ? (
            <View className="flex-row items-center gap-3.5 rounded-2xl border border-border/70 bg-surface p-4">
              <View className={cn('h-11 w-11 shrink-0 items-center justify-center rounded-xl', tier === 'PLUS' ? 'bg-accent-subtle' : 'bg-primary-subtle')}>
                <Icon icon={tier === 'PLUS' ? Crown : Shield} tone={tier === 'PLUS' ? 'accent' : 'primary'} size={22} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                {knownTier ? (
                  <>
                    <Text variant="h3" className="font-bold text-foreground">
                      {t(tier === 'PLUS' ? 'lessons.plus' : 'tabs.planFree')}
                    </Text>
                    <Text variant="caption" className="text-muted-foreground">
                      {t(tier === 'PLUS' ? 'plan.plusDescription' : 'plan.freeDescription')}
                    </Text>
                  </>
                ) : null}
                {expiry ? (
                  <Text variant="caption" className="font-medium text-foreground/80" numberOfLines={1}>
                    {t('plan.validUntil', { date: expiry })}
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {!features.length ? (
            <EmptyState title={t('plan.noFeatures')} />
          ) : (
            <ListSection>
              {sections.map((section, sectionIndex) => (
                <View key={section.title} className={sectionIndex > 0 ? 'border-t border-border' : undefined}>
                  <View className="bg-muted/40 px-4 py-2">
                    <Text variant="caption" className="font-semibold text-muted-foreground">{section.title}</Text>
                  </View>
                  {section.features.map((feature, index) => (
                    <FeatureRow key={feature.featureKey} feature={feature} first={index === 0} date={date} />
                  ))}
                </View>
              ))}
            </ListSection>
          )}
        </>
      ) : offline ? (
        <AlertBanner tone="warning" message={t('plan.offline')} />
      ) : isError ? (
        <ErrorState onRetry={retry} />
      ) : (
        <Skeleton className="h-32 w-full rounded-2xl" />
      )}
    </Screen>
  );
}
