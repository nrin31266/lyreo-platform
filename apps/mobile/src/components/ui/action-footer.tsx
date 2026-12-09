import type { PropsWithChildren } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { screenGutter } from '@/theme/layout';

type ActionFooterProps = PropsWithChildren<{
  keyboardAware?: boolean;
  fullBleed?: boolean;
}>;

/**
 * Bottom action dock. Full-bleed bars extend cleanly past Screen's horizontal gutters and add
 * breathing room above system navigation bars (`bottom + 12`).
 */
export function ActionFooter({
  children,
  keyboardAware = false,
  fullBleed = true,
}: ActionFooterProps) {
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const gutter = screenGutter(width);

  const horizontalStyle = fullBleed
    ? {
        marginLeft: -(gutter + left),
        marginRight: -(gutter + right),
        paddingLeft: gutter + left,
        paddingRight: gutter + right,
        paddingBottom: bottom + 12,
      }
    : {
        paddingHorizontal: 12,
        paddingBottom: bottom + 12,
      };

  const content = (
    <View className="mt-auto gap-2 border-t border-border bg-surface pt-3" style={horizontalStyle}>
      {children}
    </View>
  );

  return keyboardAware ? <KeyboardStickyView style={{ marginTop: 'auto' }}>{content}</KeyboardStickyView> : content;
}
