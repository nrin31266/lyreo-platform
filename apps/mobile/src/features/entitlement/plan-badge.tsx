import { Crown } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Icon } from '@/components/ui/icon';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';

export const planLabelKey = {
  FREE: 'tabs.planFree',
  PLUS: 'entitlement.badges.plus',
} as const;

export function PlanBadge({ plan }: { plan: keyof typeof planLabelKey }) {
  const { t } = useTranslation('mobile');
  const colors = useSafeThemeColors();
  if (plan === 'FREE') return <Badge label={t(planLabelKey.FREE)} tone="outline" />;
  return <Badge
    label={t(planLabelKey.PLUS)}
    className="bg-accent"
    labelClassName="text-accent-foreground"
    icon={<Icon icon={Crown} color={colors.accentForeground} size="inline" />}
  />;
}
