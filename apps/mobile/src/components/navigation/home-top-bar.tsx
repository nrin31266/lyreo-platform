import { type ComponentProps, type ReactNode } from 'react';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Avatar } from '@/components/ui/avatar';
import { Text } from '@/components/ui/text';
import { spacing } from '@/theme';

type HomeTopBarProps = {
  greeting?: string;
  learningContext?: string;
  avatar: Omit<ComponentProps<typeof Avatar>, 'size'>;
  onOpenProfile?: () => void;
  actions?: ReactNode;
  inbox?: ReactNode;
};

export function HomeTopBar({
  learningContext,
  avatar,
  greeting,
  onOpenProfile,
  actions,
  inbox,
}: HomeTopBarProps) {
  return (
    <View
      className="flex-row items-center justify-between gap-2.5 pb-1"
      style={{ paddingTop: spacing.xs }}
    >
      <AnimatedPressable
        disabled={!onOpenProfile}
        onPress={onOpenProfile}
        accessibilityRole={onOpenProfile ? 'button' : undefined}
        accessibilityLabel={greeting ?? avatar.name}
        className="min-w-0 flex-1 flex-row items-center gap-2.5 py-0.5 active:opacity-80"
        style={{ minHeight: 44 }}
      >
        <Avatar {...avatar} size="md" />
        <View className="min-w-0 flex-1">
          {greeting ? (
            <Text variant="h3" numberOfLines={1} className="leading-tight">
              {greeting}
            </Text>
          ) : null}
          {learningContext ? (
            <Text variant="caption" numberOfLines={1} className="mt-0.5 text-muted-foreground">
              {learningContext}
            </Text>
          ) : null}
        </View>
      </AnimatedPressable>

      {actions || inbox ? (
        <View className="shrink-0 flex-row items-center gap-1.5">
          {actions}
          {inbox}
        </View>
      ) : null}
    </View>
  );
}
