import { Check } from 'lucide-react-native';
import { View } from 'react-native';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

type WordBankProps = {
  title: string;
  words: ReadonlyArray<{ id: string; label: string; selected?: boolean; disabled?: boolean }>;
  onWordPress: (id: string) => void;
};

export function WordBank({ title, words, onWordPress }: WordBankProps) {
  return (
    <View className="gap-2">
      <Text variant="subtitle" accessibilityRole="header">{title}</Text>
      <View className="flex-row flex-wrap gap-2">
        {words.map((word) => (
          <Chip
            key={word.id}
            label={word.label}
            selected={word.selected}
            disabled={word.disabled}
            icon={<View className="w-3.5">{word.selected ? <Icon icon={Check} size="inline" tone="primaryForeground" accessible={false} importantForAccessibility="no" /> : null}</View>}
            onPress={() => onWordPress(word.id)}
            className="min-h-12 max-w-full"
          />
        ))}
      </View>
    </View>
  );
}
