import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import { type ReactNode, useEffect, useId, useMemo, useRef } from 'react';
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
import { useSafeThemeColors } from './use-safe-theme';

export type SheetProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
  headerAction?: ReactNode;
  scrollable?: boolean;
  className?: string;
  contentClassName?: string;
  heightPercent?: number;
  maxWidth?: number;
  portalName?: string;
};

type SheetSnapshot = Pick<
  SheetProps,
  'title' | 'closeLabel' | 'children' | 'footer' | 'headerAction' | 'scrollable' | 'className' | 'contentClassName' | 'heightPercent' | 'maxWidth'
>;

export function Sheet({
  open,
  onClose,
  title,
  closeLabel = 'Close',
  children,
  footer,
  headerAction,
  scrollable = true,
  className,
  contentClassName,
  heightPercent,
  maxWidth,
  portalName,
}: SheetProps) {
  const id = useId();
  const colors = useSafeThemeColors();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const { visible, interactive, headingRef, progress, close } = useModalOverlay(open, onClose);
  const drag = useSharedValue(0);
  const panelHeight = useSharedValue(0);
  const closing = useSharedValue(false);
  const snapshotRef = useRef<SheetSnapshot | null>(null);

  const currentSnapshot: SheetSnapshot = {
    title,
    closeLabel,
    children,
    footer,
    headerAction,
    scrollable,
    className,
    contentClassName,
    heightPercent,
    maxWidth,
  };
  if (open || (visible && snapshotRef.current === null)) {
    snapshotRef.current = currentSnapshot;
  }
  const active = open ? currentSnapshot : (snapshotRef.current ?? currentSnapshot);

  useEffect(() => {
    if (open) {
      drag.set(0);
      closing.set(false);
    }
  }, [closing, drag, open]);

  useEffect(() => {
    if (!visible) {
      snapshotRef.current = null;
    }
  }, [visible]);

  const pan = useMemo(() => Gesture.Pan()
    .enabled(interactive)
    .activeOffsetY(8)
    .onUpdate((event) => {
      drag.set(Math.max(0, event.translationY));
    })
    .onEnd((event) => {
      if (event.translationY >= 84 || (event.translationY >= 20 && event.velocityY > 750)) {
        closing.set(true);
        scheduleOnRN(close);
      } else {
        drag.set(withSpring(0, { duration: 300, dampingRatio: 0.85, velocity: event.velocityY }));
      }
    })
    .onFinalize((_event, success) => {
      if (!success && !closing.get()) {
        drag.set(withSpring(0, { duration: 300, dampingRatio: 0.85 }));
      }
    }), [close, closing, drag, interactive]);

  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * ((panelHeight.get() || height) + 32) + drag.get() }],
  }));
  const scrim = useAnimatedStyle(() => ({
    opacity: progress.get() * Math.max(0, 1 - drag.get() / (panelHeight.get() || height)),
  }));

  if (!visible) return null;

  const fixedHeight = active.heightPercent != null ? Math.round(height * (active.heightPercent / 100)) : undefined;
  const maxPanelHeight = Math.min(Math.round(height * 0.92), Math.max(240, Math.round(height - insets.top - spacing.md)));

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
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }, scrim]}>
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            style={StyleSheet.absoluteFill}
            onPress={close}
          />
        </Animated.View>
        <KeyboardAvoidingView
          behavior="padding"
          enabled={interactive}
          automaticOffset
          pointerEvents="box-none"
          className="flex-1 justify-end"
          style={{ paddingTop: insets.top + spacing.sm, paddingLeft: insets.left, paddingRight: insets.right }}
        >
          <Animated.View
            onLayout={(event) => panelHeight.set(event.nativeEvent.layout.height)}
            style={[
              {
                width: '100%',
                maxWidth: active.maxWidth ?? layout.readingWidth,
                maxHeight: fixedHeight != null ? '100%' : maxPanelHeight,
                ...(fixedHeight != null ? { height: fixedHeight, flexShrink: 1 } : {}),
                alignSelf: 'center',
              },
              panel,
            ]}
          >
            <View
              className={cn(
                'w-full rounded-t-2xl border-t border-border bg-surface-elevated',
                fixedHeight != null ? 'flex-1' : 'max-h-full',
                active.className,
              )}
              style={{
                paddingHorizontal: screenGutter(width),
                paddingBottom: insets.bottom + spacing.md,
              }}
            >
              <GestureDetector gesture={pan}>
                <View collapsable={false}>
                  <View className="h-5 items-center justify-center">
                    <View className="h-1 w-10 rounded-pill bg-input" />
                  </View>
                  <View className="mb-1.5 flex-row items-center gap-2">
                    {active.title ? (
                      <View ref={headingRef} className="min-w-0 flex-1" accessible accessibilityRole="header" accessibilityLabel={active.title}>
                        <Text variant="h2">{active.title}</Text>
                      </View>
                    ) : null}
                    <View className="ml-auto flex-row items-center gap-1.5">
                      {active.headerAction}
                      <IconButton
                        accessibilityLabel={active.closeLabel ?? 'Close'}
                        variant="surface"
                        icon={<Icon icon={X} tone="muted" />}
                        onPress={close}
                      />
                    </View>
                  </View>
                </View>
              </GestureDetector>
              {active.scrollable ? (
                <KeyboardAwareScrollView
                  className={cn('shrink', active.contentClassName)}
                  showsVerticalScrollIndicator={false}
                  bottomOffset={16}
                  keyboardShouldPersistTaps="handled"
                >
                  {active.children}
                </KeyboardAwareScrollView>
              ) : (
                <View className={cn('shrink', active.contentClassName)}>
                  {active.children}
                </View>
              )}
              {active.footer ? <View className="border-t border-border/50 pt-3">{active.footer}</View> : null}
            </View>
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Portal>
  );
}
