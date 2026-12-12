import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react-native';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';

type StudySessionHeaderProps = {
  backLabel: string;
  title?: string;
  onBack: () => void;
  rightAction?: ReactNode;
  compactBack?: boolean;
};

export function StudySessionHeader({ backLabel, title, onBack, rightAction, compactBack = false }: StudySessionHeaderProps) {
  return (
    <View className="min-h-12 flex-row items-center gap-2">
      {compactBack ? <IconButton accessibilityLabel={backLabel} icon={<Icon icon={ArrowLeft} tone="primary" accessible={false} />}
        onPress={onBack} /> : (
        <Button variant="ghost" size="sm" className="min-h-12 shrink-0" labelClassName="shrink-0"
          leftIcon={<Icon icon={ArrowLeft} tone="primary" />} onPress={onBack}>
          {backLabel}
        </Button>
      )}
      {title ? <Text variant="caption" numberOfLines={1} className="min-w-0 flex-1 text-right">{title}</Text> : <View className="flex-1" />}
      {rightAction ? <View className="shrink-0 flex-row items-center gap-1.5">{rightAction}</View> : null}
    </View>
  );
}
