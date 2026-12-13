import { Portal } from '@rn-primitives/portal';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { layout, motion, spacing } from '@/theme';
import { alertTones, type AlertTone } from './alert-banner';
import { Icon } from './icon';
import { Text } from './text';

type Toast = {
  message: string;
  tone?: AlertTone;
  title?: string;
  actionLabel?: string;
  onAction?: () => void;
};

const ToastContext = createContext<{ showToast: (toast: Toast) => void } | null>(null);

export function ToastProvider({ children }: PropsWithChildren) {
  const [toast, setToast] = useState<Toast | null>(null);
  const showToast = useCallback((next: Toast) => setToast({ ...next }), []);
  // A finishing swipe or timer must not clear a newer notification.
  const dismiss = useCallback(() => setToast(current => current === toast ? null : current), [toast]);
  const api = useMemo(() => ({ showToast }), [showToast]);

  useEffect(() => {
    if (!toast) return;
    if (Platform.OS === 'ios') {
      const announcement = toast.title ? `${toast.title}. ${toast.message}` : toast.message;
      AccessibilityInfo.announceForAccessibility(announcement);
    }
    const timer = setTimeout(dismiss, 4500);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastOverlay toast={toast} dismiss={dismiss} /> : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const toast = useContext(ToastContext);
  if (!toast) throw new Error('useToast must be used within ToastProvider');
  return toast;
}

export function useOptionalToast() {
  return useContext(ToastContext);
}

function ToastOverlay({ toast, dismiss }: { toast: Toast; dismiss: () => void }) {
  const { top, left, right } = useSafeAreaInsets();
  const tokens = alertTones[toast.tone ?? 'info'];
  const offset = useSharedValue(0);
  useEffect(() => { offset.set(0); }, [toast, offset]);
  const gesture = useMemo(() => Gesture.Pan()
    .activeOffsetY(-8)
    .onUpdate((event) => offset.set(Math.min(0, event.translationY)))
    .onEnd((event) => {
      if (event.translationY <= -24 || event.velocityY < -500) scheduleOnRN(dismiss);
      else offset.set(withTiming(0, { duration: motion.fast }));
    })
    .onFinalize((_event, success) => {
      if (!success) offset.set(withTiming(0, { duration: motion.fast }));
    }), [dismiss, offset]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  const handleAction = useCallback(() => {
    const action = toast.onAction;
    dismiss();
    action?.();
  }, [dismiss, toast.onAction]);

  return (
    <Portal name="lyreo-toast">
      <View
        className="absolute items-center"
        style={{ top: top + spacing.sm, left: left + spacing.md, right: right + spacing.md, zIndex: 20 }}
        pointerEvents="box-none"
      >
        <View className="w-full items-center" pointerEvents="box-none" style={{ maxWidth: layout.formWidth }}>
          <GestureDetector gesture={gesture}>
            <Animated.View
              className="min-h-11 max-w-full flex-row items-center gap-2 rounded-md border border-border bg-surface-elevated px-3 shadow-sm"
              entering={FadeIn.duration(motion.fast)}
              exiting={FadeOut.duration(motion.fast)}
              style={style}
            >
              <Icon icon={tokens.icon} tone={tokens.iconTone} size="inline" />
              <View
                accessible
                accessibilityRole="alert"
                accessibilityLiveRegion={toast.tone === 'error' ? 'assertive' : 'polite'}
                className="min-w-0 shrink gap-0.5 py-2.5"
              >
                {toast.title ? <Text className="text-sm font-semibold">{toast.title}</Text> : null}
                <Text className="text-sm">{toast.message}</Text>
              </View>
              {toast.actionLabel && toast.onAction ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={toast.actionLabel}
                  onPress={handleAction}
                  className="min-h-12 min-w-12 max-w-[40%] items-center justify-center px-1 py-1 active:opacity-70"
                >
                  <Text className="text-center text-sm font-semibold text-primary">{toast.actionLabel}</Text>
                </Pressable>
              ) : null}
            </Animated.View>
          </GestureDetector>
        </View>
      </View>
    </Portal>
  );
}
