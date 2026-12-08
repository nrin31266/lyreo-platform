import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { motion } from '@/theme';
import { Icon } from './icon';
import { Text } from './text';

type AccordionProps = {
  title: string;
  children: ReactNode;
  defaultExpanded?: boolean;
};

export function Accordion({ title, children, defaultExpanded = false }: AccordionProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <Animated.View layout={LinearTransition.duration(motion.normal)} className="rounded-md border border-border bg-surface">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        className="min-h-12 flex-row items-center gap-3 px-3 py-2.5 active:opacity-80"
        onPress={() => setExpanded((open) => !open)}
      >
        <Text className="flex-1 font-semibold">{title}</Text>
        <Icon icon={expanded ? ChevronUp : ChevronDown} size="inline" tone="muted" />
      </Pressable>
      {expanded ? (
        <Animated.View entering={FadeIn.duration(motion.fast)} exiting={FadeOut.duration(motion.fast)}>
          <View className="px-3 pb-3">{children}</View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
