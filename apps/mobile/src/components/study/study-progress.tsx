import { View } from 'react-native';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';

export function StudyProgress({ current, total, label, compactLabel }: {
  current: number;
  total: number;
  label: string;
  compactLabel?: string;
}) {
  const bar = <ProgressBar className={compactLabel ? 'h-1 flex-1' : 'h-1.5'}
    value={total > 0 ? (current / total) * 100 : 0} accessibilityLabel={label} />;

  if (compactLabel) {
    return (
      <View className="flex-row items-center gap-2">
        {bar}
        <Text variant="caption" numeric className="shrink font-medium" accessible={false} importantForAccessibility="no">
          {compactLabel}
        </Text>
      </View>
    );
  }

  return (
    <View className="gap-1">
      <Text variant="caption" numeric className="font-semibold text-primary" accessible={false} importantForAccessibility="no">
        {label}
      </Text>
      {bar}
    </View>
  );
}
