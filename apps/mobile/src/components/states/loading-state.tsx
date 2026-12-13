import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';

export function LoadingState({ label }: { label?: string }) {
  const colors = useSafeThemeColors();
  const reducedMotion = useReducedMotion();
  const { t } = useTranslation(['mobile', 'common']);
  const loadingLabel = label ?? t('common:status.loading');
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite"
      accessibilityLabel={loadingLabel}
      className="flex-row items-center justify-center gap-2 px-3 py-4"
    >
      {!reducedMotion ? (
        <ActivityIndicator testID="loading-indicator" accessible={false} importantForAccessibility="no" color={colors.primary} />
      ) : null}
      <Text className="shrink text-center text-sm text-muted-foreground">{loadingLabel}</Text>
    </View>
  );
}
