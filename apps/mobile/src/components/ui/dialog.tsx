import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import { type ReactNode, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView, KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, spacing } from '@/theme';
import { Icon } from './icon';
import { IconButton } from './icon-button';
import { useModalOverlay } from './modal-overlay';
import { Text } from './text';

type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  mascot?: ReactNode;
  footer?: ReactNode;
};

export function Dialog({ open, onClose, title, children, mascot, footer }: DialogProps) {
  const id = useId();
  const { t } = useTranslation('common');
  const { top, bottom, left, right } = useSafeAreaInsets();
  const { visible, interactive, headingRef, progress, close } = useModalOverlay(open, onClose);
  const scrim = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const panel = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ scale: 0.96 + progress.get() * 0.04 }],
  }));

  if (!visible) return null;

  return (
    <Portal name={id}>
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
        <KeyboardAvoidingView
          behavior="padding"
          automaticOffset
          pointerEvents="box-none"
          className="flex-1 justify-center"
          style={{ paddingTop: top + spacing.md, paddingBottom: bottom + spacing.md, paddingLeft: left + spacing.gutter, paddingRight: right + spacing.gutter }}
        >
          <Animated.View
            className="max-h-full w-full self-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4"
            style={[{ maxWidth: layout.formWidth }, panel]}
          >
            <View className="flex-row items-center gap-2">
              <View ref={headingRef} className="min-w-0 flex-1" accessible accessibilityRole="header" accessibilityLabel={title}>
                <Text variant="h2">{title}</Text>
              </View>
              <IconButton
                accessibilityLabel={t('actions.close')}
                icon={<Icon icon={X} tone="muted" />}
                onPress={close}
              />
            </View>
            <KeyboardAwareScrollView keyboardShouldPersistTaps="handled" className="shrink" bottomOffset={16}>
              {mascot ? <View className="items-center pb-3">{mascot}</View> : null}
              {children}
            </KeyboardAwareScrollView>
            {footer}
          </Animated.View>
        </KeyboardAvoidingView>
      </View>
    </Portal>
  );
}
