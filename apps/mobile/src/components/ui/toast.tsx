import { Portal } from '@rn-primitives/portal';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { motion } from '@/theme';
import { AlertBanner, type AlertTone } from './alert-banner';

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
  const dismiss = useCallback(() => setToast(null), []);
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
  const { top } = useSafeAreaInsets();
  const offset = useSharedValue(0);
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
      <View className="absolute left-4 right-4 items-center" style={{ top: top + 8, zIndex: 20 }} pointerEvents="box-none">
        <GestureDetector gesture={gesture}>
          <Animated.View
            className="w-full max-w-md rounded-md shadow-md"
            entering={FadeIn.duration(motion.fast)}
            exiting={FadeOut.duration(motion.fast)}
            style={style}
          >
            <AlertBanner
              tone={toast.tone}
              title={toast.title}
              message={toast.message}
              actionLabel={toast.actionLabel}
              onAction={toast.onAction ? handleAction : undefined}
            />
          </Animated.View>
        </GestureDetector>
      </View>
    </Portal>
  );
}
