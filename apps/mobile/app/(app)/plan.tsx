import { CheckCircle2, LockKeyhole } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Icon } from '@/components/ui/icon';
import { ListSection } from '@/components/ui/list-section';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

export default function PlanScreen() {
  const { t, i18n } = useTranslation('mobile');
  const { entitlements, isPlus, validUntil, features, isError, refetch } = useEntitlements();
  const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
  return <Screen contentWidth="reading">
    <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
    <ScreenHeader title={t('plan.title')} action={entitlements ? <PlanBadge plan={isPlus ? 'PLUS' : 'FREE'} /> : null} />
    {isError ? <ErrorState onRetry={() => void refetch()} /> : null}
    {entitlements ? <>
      {validUntil ? <Text variant="caption">{t('plan.validUntil', { date: date.format(new Date(validUntil)) })}</Text> : null}
      {features.length === 0 ? <EmptyState title={t('plan.noFeatures')} /> : <ListSection>
        {features.map((feature, index) => {
          const available = feature.granted && !feature.lockReason;
          const usage = feature.limit != null && feature.used != null
            ? t('entitlement.usageCount', { used: feature.used, limit: feature.limit }) : null;
          return <View key={feature.featureKey} className={cn('gap-1.5 px-3.5 py-3', index > 0 && 'border-t border-border')}>
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text className="min-w-[136px] flex-1 font-semibold">{t(`plan.features.${feature.featureKey.replaceAll('.', '_')}`, {
                defaultValue: feature.featureKey,
              })}</Text>
              <View className="flex-row items-center gap-1">
                <Icon icon={available ? CheckCircle2 : LockKeyhole} tone={available ? 'success' : 'muted'} size="inline" />
                <Text variant="caption" className={cn('shrink font-medium', available && 'text-success')}>
                  {feature.lockReason ? t(`plan.locks.${feature.lockReason}`) : t(available ? 'plan.available' : 'plan.locks.FEATURE_UNAVAILABLE')}
                </Text>
              </View>
            </View>
            {usage ? <ProgressBar className="h-1.5" tone={feature.remaining === 0 ? 'warning' : 'primary'}
              value={100 * (feature.used ?? 0) / Math.max(1, feature.limit ?? 0)} accessibilityLabel={usage} /> : null}
            {usage || feature.remaining != null ? <View className="flex-row flex-wrap items-center justify-between gap-2">
              {usage ? <Text variant="caption" numeric>{usage}</Text> : null}
              {feature.remaining != null ? <Text variant="caption" numeric>{t('plan.remaining', { count: feature.remaining })}</Text> : null}
            </View> : null}
            {feature.resetAt ? <Text variant="caption">{t('plan.resetsUtc', { date: date.format(new Date(feature.resetAt)) })}</Text> : null}
          </View>;
        })}
      </ListSection>}
    </> : !isError ? <Skeleton className="h-32 w-full" /> : null}
  </Screen>;
}
