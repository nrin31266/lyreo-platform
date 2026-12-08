import { AudioLines } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';

type TranscriptCueProps = {
  timestamp: string;
  line: string;
  translation?: string;
  active: boolean;
  onPress: () => void;
};

export function TranscriptCue({ timestamp, line, translation, active, onPress }: TranscriptCueProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      className={cn('min-h-12 gap-1.5 rounded-lg px-3 py-2.5 active:opacity-75', active ? 'bg-primary-subtle' : 'bg-surface')}
    >
      <View className="flex-row items-center gap-1.5">
        <View className="w-4">
          {active ? <Icon icon={AudioLines} size="inline" tone="primary" accessible={false} importantForAccessibility="no" /> : null}
        </View>
        <Text variant="caption" numeric className="font-semibold text-primary">{timestamp}</Text>
      </View>
      <Text className="font-medium">{line}</Text>
      {translation ? <Text variant="caption">{translation}</Text> : null}
    </Pressable>
  );
}
