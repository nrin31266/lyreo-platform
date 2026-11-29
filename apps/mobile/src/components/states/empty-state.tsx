import type { LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

let InboxIcon: LucideIcon | undefined;
try {
  // Lazy require avoids crashing Jest suites that do not mock or transform lucide-react-native's .mjs entry.
  InboxIcon = (require('lucide-react-native') as { Inbox?: LucideIcon }).Inbox;
} catch {
  InboxIcon = undefined;
}

type EmptyStateProps = {
  title?: string;
  message?: string;
  icon?: ReactNode;
  action?: ReactNode;
};

export function EmptyState({ title, message, icon, action }: EmptyStateProps) {
  const { t } = useTranslation('mobile');
  const resolvedIcon = icon ?? (InboxIcon ? <Icon icon={InboxIcon} size={20} tone="muted" /> : null);
  return (
    <View className="items-start gap-2.5 rounded-lg border border-border bg-surface p-5">
      {resolvedIcon ? (
        <View className="h-10 w-10 items-center justify-center rounded-full bg-muted">
          {resolvedIcon}
        </View>
      ) : null}
      <View className="gap-1">
        <Text variant="title" className="text-lg">
          {title ?? t('states.empty.title')}
        </Text>
        <Text className="text-sm leading-5 text-muted-foreground">
          {message ?? t('states.empty.message')}
        </Text>
      </View>
      {action ? <View className="mt-1">{action}</View> : null}
    </View>
  );
}
