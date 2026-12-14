import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { registerPurgeHandler } from '@/api/purge-registry';
import { layout, motion, spacing } from '@/theme';
import { alertTones, type AlertTone } from './alert-banner';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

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

  // ToastProvider outlives the authenticated stack. Clear the old learner's
  // message and action even on rejected refreshes that emit no logout event.
  useEffect(() => registerPurgeHandler('mobile:toast', () => setToast(null)), []);

  useEffect(() => {
    if (!toast) return;
    if (Platform.OS === 'ios') {
      const announcement = toast.title ? `${toast.title}. ${toast.message}` : toast.message;
      AccessibilityInfo.announceForAccessibility(announcement);
    }
    const duration = toast.actionLabel && toast.onAction ? 7000 : 4500;
    let active = true;
    let timer = setTimeout(dismiss, duration);
    if (Platform.OS === 'android') {
      // Respect the user's time-to-take-action setting without delaying first paint.
      void AccessibilityInfo.getRecommendedTimeoutMillis(duration).then(recommended => {
        if (!active || recommended <= duration) return;
        clearTimeout(timer);
        timer = setTimeout(dismiss, recommended);
      }).catch(() => { /* Keep the default timeout if the native service is unavailable. */ });
    }
    return () => { active = false; clearTimeout(timer); };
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
  const { t } = useTranslation('common');
  const colors = useSafeThemeColors();
  const { top, left, right } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const actionBelow = width - left - right < 320 || fontScale >= layout.largeTextScale
    || (toast.actionLabel?.length ?? 0) > 12;
  const handled = useRef<Toast | null>(null);
  const tone = toast.tone ?? 'info';
  const tokens = alertTones[tone];
  const badgeBg = tone === 'success'
    ? colors.successSubtle
    : tone === 'warning'
      ? colors.warningSubtle
      : tone === 'error'
        ? colors.destructiveSubtle
        : colors.infoSubtle;
  const offset = useSharedValue(0);
  useEffect(() => { offset.set(0); }, [toast, offset]);
  const gesture = useMemo(() => Gesture.Pan()
    .activeOffsetY(-8)
    .onUpdate((event) => offset.set(Math.min(0, event.translationY)))
    .onEnd((event) => {
      if (event.translationY <= -24 || event.velocityY < -500) scheduleOnRN(dismiss);
      else offset.set(reduceMotion ? 0 : withTiming(0, { duration: motion.fast }));
    })
    .onFinalize((_event, success) => {
      if (!success) offset.set(reduceMotion ? 0 : withTiming(0, { duration: motion.fast }));
    }), [dismiss, offset, reduceMotion]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  const handleAction = useCallback(() => {
    if (handled.current === toast) return;
    handled.current = toast;
    const action = toast.onAction;
    dismiss();
    action?.();
  }, [dismiss, toast]);

  const action = toast.actionLabel && toast.onAction ? (
    <Pressable accessibilityRole="button" accessibilityLabel={toast.actionLabel}
      onPress={handleAction} className="min-h-11 min-w-11 max-w-full items-center justify-center rounded-xl px-2.5 active:opacity-70">
      <Text className="text-sm font-semibold" style={{ color: colors.primary }}>{toast.actionLabel}</Text>
    </Pressable>
  ) : null;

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
              className="w-full overflow-hidden rounded-2xl border pl-3 pr-1"
              entering={reduceMotion ? undefined : FadeIn.duration(motion.fast)}
              exiting={reduceMotion ? undefined : FadeOut.duration(motion.fast)}
              style={[
                {
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.border,
                  ...Platform.select({
                    ios: {
                      shadowColor: colors.foreground,
                      shadowOpacity: 0.12,
                      shadowRadius: 12,
                      shadowOffset: { width: 0, height: 4 },
                    },
                    android: { elevation: 6 },
                    web: { boxShadow: `0 8px 24px -6px ${colors.overlay}` },
                  }),
                },
                style,
              ]}
            >
              <View className="min-h-12 flex-row items-center">
                <View
                  className="mr-3 h-8 w-8 items-center justify-center rounded-full"
                  style={{ backgroundColor: badgeBg }}
                >
                  <Icon icon={tokens.icon} tone={tokens.iconTone} size={17} />
                </View>
                <View accessible accessibilityRole="alert"
                  accessibilityLiveRegion={toast.tone === 'error' ? 'assertive' : 'polite'}
                  className="min-w-0 flex-1 gap-0.5 py-2.5 pr-1">
                  {toast.title ? (
                    <Text className="text-sm font-semibold" style={{ color: colors.foreground }}>
                      {toast.title}
                    </Text>
                  ) : null}
                  <Text
                    className={toast.title ? 'text-sm' : 'text-sm font-medium'}
                    style={{ color: toast.title ? colors.mutedForeground : colors.foreground }}
                  >
                    {toast.message}
                  </Text>
                </View>
                {actionBelow ? null : action}
                <IconButton accessibilityLabel={t('actions.close')} onPress={dismiss}
                  icon={<Icon icon={X} tone="muted" size={17} />} />
              </View>
              {actionBelow && action ? (
                <View className="items-start border-t pr-3" style={{ borderColor: colors.border }}>
                  {action}
                </View>
              ) : null}
            </Animated.View>
          </GestureDetector>
        </View>
      </View>
    </Portal>
  );
}
