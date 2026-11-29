import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Text } from './text';

type ScreenHeaderProps = {
  title: string;
  eyebrow?: string;
  description?: string;
  action?: ReactNode;
};

export function ScreenHeader({ title, eyebrow, description, action }: ScreenHeaderProps) {
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center gap-3">
        <View className="min-w-0 flex-1 gap-0.5">
          {eyebrow ? <Text variant="eyebrow">{eyebrow}</Text> : null}
          <Text variant="display" accessibilityRole="header">{title}</Text>
        </View>
        {action}
      </View>
      {description ? <Text variant="caption">{description}</Text> : null}
    </View>
  );
}
