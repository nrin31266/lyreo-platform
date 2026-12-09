import { AccessBadge } from '@/components/study/study-badges';

export const planLabelKey = {
  FREE: 'tabs.planFree',
  PLUS: 'entitlement.badges.plus',
} as const;

export function PlanBadge({
  plan,
  locked = false,
  className,
}: {
  plan: keyof typeof planLabelKey;
  locked?: boolean;
  className?: string;
}) {
  return <AccessBadge plan={plan} locked={locked} className={className} />;
}
