import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/ui/text';

type StudyPassageProps = {
  passage: ReactNode;
  support?: string;
  title?: string;
};

export function StudyPassage({ passage, support, title }: StudyPassageProps) {
  return (
    <View className="gap-2 rounded-lg bg-primary-subtle px-4 py-3">
      {title ? <Text variant="caption" accessibilityRole="header" className="font-semibold text-primary-subtle-foreground">{title}</Text> : null}
      <Text selectable variant="h3">{passage}</Text>
      {support ? <Text selectable className="text-primary-subtle-foreground">{support}</Text> : null}
    </View>
  );
}
