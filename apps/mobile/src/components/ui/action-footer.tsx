import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type ActionFooterProps = PropsWithChildren<{ keyboardAware?: boolean }>;

export function ActionFooter({ children, keyboardAware = false }: ActionFooterProps) {
  const { bottom } = useSafeAreaInsets();
  const content = (
    <View className="mt-auto gap-2 border-t border-border bg-surface px-4 pt-3" style={{ paddingBottom: Math.max(12, bottom) }}>
      {children}
    </View>
  );
  return keyboardAware ? <KeyboardStickyView style={{ marginTop: 'auto' }}>{content}</KeyboardStickyView> : content;
}
