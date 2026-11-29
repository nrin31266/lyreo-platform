import type { LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

let AlertTriangleIcon: LucideIcon | undefined;
try {
  // Lazy require avoids crashing Jest suites that do not mock or transform lucide-react-native's .mjs entry.
  AlertTriangleIcon = (require('lucide-react-native') as { AlertTriangle?: LucideIcon }).AlertTriangle;
} catch {
  AlertTriangleIcon = undefined;
}

type ErrorStateProps = {
  title?: string;
  message?: string;
  correlationId?: string;
  onRetry?: () => void;
};

export function ErrorState({ title, message, correlationId, onRetry }: ErrorStateProps) {
  const { t } = useTranslation(['mobile', 'common']);
  return (
    <View className="items-start gap-3 rounded-lg border border-border bg-surface p-5">
      {AlertTriangleIcon ? (
        <View className="h-10 w-10 items-center justify-center rounded-full bg-destructive-subtle">
          <Icon icon={AlertTriangleIcon} size={20} tone="destructive" />
        </View>
      ) : null}
      <View className="gap-1">
        <Text accessibilityRole="alert" variant="title" className="text-lg">
          {title ?? t('mobile:states.error.title')}
        </Text>
        <Text className="text-sm leading-5 text-muted-foreground">
          {message ?? t('mobile:states.error.message')}
        </Text>
      </View>
      {correlationId ? (
        <View className="rounded-sm bg-muted px-2.5 py-1">
          <Text variant="caption" selectable className="font-medium text-muted-foreground">
            {correlationId}
          </Text>
        </View>
      ) : null}
      {onRetry ? (
        <Button className="mt-1" variant="outline" onPress={onRetry}>
          {t('common:actions.retry')}
        </Button>
      ) : null}
    </View>
  );
}
