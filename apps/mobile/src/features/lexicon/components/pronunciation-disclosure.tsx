import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

/** Native layout must grow with the recording controls so their visible area remains touchable. */
export function PronunciationDisclosure({ title, children }: { title: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View className="rounded-md border border-border bg-surface">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        className="min-h-11 flex-row items-center gap-3 px-3 py-2.5 active:opacity-80"
        onPress={() => setExpanded(value => !value)}>
        <Text className="flex-1 font-semibold">{title}</Text>
        <Icon icon={expanded ? ChevronUp : ChevronDown} size="inline" tone="muted" />
      </Pressable>
      {expanded ? <View className="px-3 pb-3">{children}</View> : null}
    </View>
  );
}
