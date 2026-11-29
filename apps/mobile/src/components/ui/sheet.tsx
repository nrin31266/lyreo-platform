import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import { type ReactNode, useEffect, useId, useMemo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { cn } from '@/lib/utils';
import { motion } from '@/theme';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { useModalOverlay } from './modal-overlay';
import { Text } from './text';

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
  children: ReactNode;
  className?: string;
  portalName?: string;
};

export function Sheet({
  open, onClose, title, closeLabel = 'Close', children, className, portalName,
}: SheetProps) {
  const id = useId();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { visible, interactive, headingRef, progress, close } = useModalOverlay(open, onClose);
  const drag = useSharedValue(0);
  const panelHeight = useSharedValue(0);

  useEffect(() => {
    if (open) drag.set(0);
  }, [drag, open]);

  const pan = useMemo(() => Gesture.Pan()
    .enabled(interactive)
    .activeOffsetY(8)
    .onUpdate((event) => {
      drag.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      if (event.translationY >= 84 || (event.translationY >= 20 && event.velocityY > 750)) {
        scheduleOnRN(close);
      } else {
        drag.set(withTiming(0, { duration: motion.fast }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) drag.set(withTiming(0, { duration: motion.fast }));
    }), [close, drag, interactive]);

  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * (panelHeight.get() || height) + drag.get() }],
  }));
  const scrim = useAnimatedStyle(() => ({
    opacity: progress.get() * Math.max(0, 1 - drag.get() / (panelHeight.get() || height)),
  }));

  if (!visible) return null;

  return (
    <Portal name={portalName ?? id}>
      <View
        collapsable={false}
        accessibilityViewIsModal={interactive}
        importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
        accessibilityElementsHidden={!interactive}
        onAccessibilityEscape={close}
        pointerEvents={interactive ? 'box-none' : 'none'}
        style={[StyleSheet.absoluteFill, { zIndex: 10 }]}
      >
        <Animated.View className="bg-overlay" style={[StyleSheet.absoluteFill, scrim]}>
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            style={StyleSheet.absoluteFill}
            onPress={close}
          />
        </Animated.View>
        <KeyboardAvoidingView behavior="padding" automaticOffset pointerEvents="box-none" className="flex-1 justify-end">
          <Animated.View
            className={cn('max-h-[85%] rounded-t-2xl border-t border-border bg-surface-elevated px-4 dark:border-foreground/10', className)}
            style={[{ paddingBottom: Math.max(insets.bottom, 12) }, panel]}
            onLayout={(event) => panelHeight.set(event.nativeEvent.layout.height)}
          >
            <GestureDetector gesture={pan}>
              <View collapsable={false}>
                <View className="h-7 items-center justify-center">
                  <View className="h-1 w-10 rounded-pill bg-input" />
                </View>
                <View className="mb-2 flex-row items-center gap-2">
                  {title ? (
                    <View ref={headingRef} className="min-w-0 flex-1" accessible accessibilityRole="header" accessibilityLabel={title}>
                      <Text variant="h2">{title}</Text>
                    </View>
                  ) : null}
                  <IconButton
                    accessibilityLabel={closeLabel}
                    variant="surface"
                    size="sm"
                    icon={<Icon icon={X} size={18} tone="muted" />}
                    onPress={close}
                    className="ml-auto"
                  />
                </View>
              </View>
            </GestureDetector>
            <KeyboardAwareScrollView className="shrink" bottomOffset={16} keyboardShouldPersistTaps="handled">
              {children}
            </KeyboardAwareScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Portal>
  );
}
