import { Crown, Lock, ShieldAlert } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import type { ApiError } from '@/api/errors';
import { AccessBadge } from '@/components/study/study-badges';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import {
  resolveUpgradePrompt,
  type FeatureAccess,
  type UpgradePromptResolution,
} from './entitlement-model';

export type UpgradePromptSheetProps = {
  open: boolean;
  onClose: () => void;
  featureAccess?: FeatureAccess | null;
  error?: ApiError | null;
  featureLabel?: string;
  onPrimaryAction?: () => void;
  primaryActionLabel?: string;
};

export function UpgradePromptSheet({
  open,
  onClose,
  featureAccess,
  error,
  featureLabel,
  onPrimaryAction,
  primaryActionLabel,
}: UpgradePromptSheetProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const resolution = resolveUpgradePrompt({ featureAccess, error });
  const copy = resolutionForCopy(resolution);

  const hasUsage = resolution?.limit !== undefined;
  const usedCount = resolution?.used ?? 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(copy.titleKey)}
      closeLabel={t('common:actions.close')}
    >
      <View className="gap-4 pb-2">
        <View className="flex-row flex-wrap items-center gap-2">
          {copy.badgeKey === 'entitlement.badges.plus' ? (
            <AccessBadge plan="PLUS" />
          ) : (
            <Badge
              tone={copy.badgeTone}
              label={t(copy.badgeKey)}
              icon={<Icon icon={copy.icon} size="inline" tone={copy.iconTone} />}
            />
          )}
          {featureLabel ? <Badge tone="outline" label={featureLabel} /> : null}
        </View>

        <Text className="text-sm leading-5 text-muted-foreground">
          {t(copy.messageKey)}
        </Text>

        {hasUsage ? (
          <Card variant="subtle" className="gap-1.5 p-3.5">
            <Text variant="subtitle">
              {t('entitlement.usageCount', {
                used: usedCount,
                limit: resolution.limit ?? 0,
              })}
            </Text>
            {resolution.formattedResetAtUtc ? (
              <Text variant="caption">
                {t('entitlement.resetsAtUtc', {
                  resetAt: resolution.formattedResetAtUtc,
                })}
              </Text>
            ) : null}
          </Card>
        ) : resolution?.formattedResetAtUtc ? (
          <Card variant="subtle" className="p-3.5">
            <Text variant="caption">
              {t('entitlement.resetsAtUtc', {
                resetAt: resolution.formattedResetAtUtc,
              })}
            </Text>
          </Card>
        ) : null}

        <View className="gap-2 pt-1">
          {onPrimaryAction ? (
            <Button onPress={onPrimaryAction}>
              {primaryActionLabel ?? t(copy.ctaKey)}
            </Button>
          ) : null}
          <Button variant={onPrimaryAction ? 'ghost' : 'default'} onPress={onClose}>
            {t('common:actions.close')}
          </Button>
        </View>
      </View>
    </Sheet>
  );
}

function resolutionForCopy(resolution: UpgradePromptResolution | null): {
  titleKey:
    | 'entitlement.quotaTitle'
    | 'entitlement.unavailableTitle'
    | 'entitlement.accessDeniedTitle'
    | 'entitlement.upgradeTitle';
  messageKey:
    | 'entitlement.quotaMessage'
    | 'entitlement.unavailableMessage'
    | 'entitlement.accessDeniedMessage'
    | 'entitlement.upgradeMessage';
  badgeKey:
    | 'entitlement.badges.quota'
    | 'entitlement.badges.unavailable'
    | 'entitlement.badges.restricted'
    | 'entitlement.badges.plus';
  badgeTone: BadgeTone;
  icon: typeof Crown;
  iconTone: 'primary' | 'warning' | 'destructive';
  ctaKey: 'entitlement.upgradeCta' | 'common:actions.close';
} {
  switch (resolution?.reason) {
    case 'QUOTA_EXCEEDED':
      return {
        titleKey: 'entitlement.quotaTitle',
        messageKey: 'entitlement.quotaMessage',
        badgeKey: 'entitlement.badges.quota',
        badgeTone: 'warning',
        icon: Lock,
        iconTone: 'warning',
        ctaKey: 'entitlement.upgradeCta',
      };
    case 'FEATURE_UNAVAILABLE':
      return {
        titleKey: 'entitlement.unavailableTitle',
        messageKey: 'entitlement.unavailableMessage',
        badgeKey: 'entitlement.badges.unavailable',
        badgeTone: 'default',
        icon: Lock,
        iconTone: 'warning',
        ctaKey: 'common:actions.close',
      };
    case 'ACCESS_DENIED':
      return {
        titleKey: 'entitlement.accessDeniedTitle',
        messageKey: 'entitlement.accessDeniedMessage',
        badgeKey: 'entitlement.badges.restricted',
        badgeTone: 'destructive',
        icon: ShieldAlert,
        iconTone: 'destructive',
        ctaKey: 'common:actions.close',
      };
    case 'FEATURE_GRANT_REQUIRED':
    default:
      return {
        titleKey: 'entitlement.upgradeTitle',
        messageKey: 'entitlement.upgradeMessage',
        badgeKey: 'entitlement.badges.plus',
        badgeTone: 'primary',
        icon: Crown,
        iconTone: 'primary',
        ctaKey: 'entitlement.upgradeCta',
      };
  }
}
