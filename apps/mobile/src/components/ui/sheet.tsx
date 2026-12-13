import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import { type ReactNode, useEffect, useId, useMemo } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { cn } from '@/lib/utils';
import { layout, spacing } from '@/theme';
import { screenGutter } from '@/theme/layout';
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
  footer?: ReactNode;
  scrollable?: boolean;
  className?: string;
  contentClassName?: string;
  portalName?: string;
};

export function Sheet({
  open, onClose, title, closeLabel = 'Close', children, footer, scrollable = true, className, contentClassName, portalName,
}: SheetProps) {
  const id = useId();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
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
        drag.set(withSpring(0, { duration: 300, dampingRatio: 0.85, velocity: event.velocityY }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success) drag.set(withSpring(0, { duration: 300, dampingRatio: 0.85 }));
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
        <KeyboardAvoidingView behavior="padding" automaticOffset pointerEvents="box-none" className="flex-1 justify-end"
          style={{ paddingLeft: insets.left, paddingRight: insets.right }}>
          <Animated.View
            className={cn('max-h-[85%] w-full self-center rounded-t-2xl border-t border-border bg-surface-elevated', className)}
            style={[{ maxWidth: layout.readingWidth, paddingHorizontal: screenGutter(width), paddingBottom: Math.max(insets.bottom, spacing.control) }, panel]}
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
                    icon={<Icon icon={X} tone="muted" />}
                    onPress={close}
                    className="ml-auto"
                  />
                </View>
              </View>
            </GestureDetector>
            {scrollable ? (
              <KeyboardAwareScrollView
                className={cn('shrink', contentClassName)}
                showsVerticalScrollIndicator={false}
                bottomOffset={16}
                keyboardShouldPersistTaps="handled"
              >
                {children}
              </KeyboardAwareScrollView>
            ) : (
              <View className={cn('shrink', contentClassName)}>
                {children}
              </View>
            )}
            {footer ? <View className="pt-3">{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Portal>
  );
}
