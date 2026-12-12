import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { APP_ROUTES } from '@/navigation/routes';

export default function PlanScreen() {
  const { t, i18n } = useTranslation('mobile');
  const { entitlements, isPlus, validUntil, features, isError, refetch } = useEntitlements();
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return <Screen contentWidth="reading">
    <BackButton label={t('tabs.profileTitle')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('plan.title')} />
    {isError ? <ErrorState onRetry={() => void refetch()} /> : null}
    {entitlements ? <>
      <Card className="items-start gap-2">
        <PlanBadge plan={isPlus ? 'PLUS' : 'FREE'} />
        {validUntil ? <Text variant="caption">{t('plan.validUntil', { date: date.format(new Date(validUntil)) })}</Text> : null}
      </Card>
      {features.length === 0 ? <EmptyState title={t('plan.noFeatures')} /> : null}
      {features.map(feature => {
        const usage = feature.limit !== null && feature.used !== null
          ? t('entitlement.usageCount', { used: feature.used, limit: feature.limit }) : null;
        return <Card key={feature.featureKey} className="gap-2">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text variant="h3" className="min-w-0 shrink">{t(`plan.features.${feature.featureKey.replaceAll('.', '_')}`, {
              defaultValue: feature.featureKey,
            })}</Text>
            <Badge tone={feature.granted ? 'success' : 'outline'}
              label={feature.lockReason ? t(`plan.locks.${feature.lockReason}`) : t(feature.granted ? 'plan.available' : 'plan.locks.FEATURE_UNAVAILABLE')} />
          </View>
          {usage ? <>
            <ProgressBar value={100 * (feature.used ?? 0) / Math.max(1, feature.limit ?? 0)} accessibilityLabel={usage} />
            <Text variant="caption" numeric>{usage}</Text>
          </> : null}
          {feature.remaining !== null ? <Text variant="caption" numeric>{t('plan.remaining', { count: feature.remaining })}</Text> : null}
          {feature.resetAt ? <Text variant="caption">{t('plan.resetsUtc', { date: date.format(new Date(feature.resetAt)) })}</Text> : null}
        </Card>;
      })}
    </> : !isError ? <Skeleton className="h-32 w-full" /> : null}
  </Screen>;
}
