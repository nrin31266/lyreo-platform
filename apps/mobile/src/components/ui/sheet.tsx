import { Portal } from '@rn-primitives/portal';
import { X } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { cn } from '../../lib/utils';
import { Icon } from './icon';
import { IconButton } from './icon-button';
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
  open,
  onClose,
  title,
  closeLabel = 'Close',
  children,
  className,
  portalName = 'lyreo-sheet',
}: SheetProps) {
  const insets = useSafeAreaInsets();
  if (!open) return null;

  return (
    <Portal name={portalName}>
      <Modal
        transparent
        visible={open}
        animationType="fade"
        statusBarTranslucent
        onRequestClose={onClose}
      >
        <View className="flex-1 justify-end">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            className="absolute inset-0 bg-overlay"
            onPress={onClose}
          />
          <View
            className={cn(
              'max-h-[85%] rounded-t-2xl border-t border-border bg-surface-elevated px-5 pt-4',
              className,
            )}
            style={{ paddingBottom: Math.max(insets.bottom, 20) }}
          >
            <View className="mb-3 self-center h-1 w-10 rounded-pill bg-border" />
            <View className="mb-3 flex-row items-center justify-between gap-3">
              <Text variant="title" className="flex-1">
                {title ?? ''}
              </Text>
              <IconButton
                accessibilityLabel={closeLabel}
                variant="surface"
                size="sm"
                icon={<Icon icon={X} size={18} tone="muted" />}
                onPress={onClose}
              />
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Portal>
  );
}
