import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react-native';
import { View } from 'react-native';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

type StudySessionHeaderProps = { backLabel: string; title?: string; onBack: () => void; rightAction?: ReactNode };

export function StudySessionHeader({ backLabel, title, onBack, rightAction }: StudySessionHeaderProps) {
  return (
    <View className="min-h-12 flex-row items-center gap-2">
      <Button variant="ghost" size="sm" className="min-h-12 shrink" labelClassName="shrink"
        leftIcon={<Icon icon={ArrowLeft} tone="primary" />} onPress={onBack}>
        {backLabel}
      </Button>
      {title ? <Text variant="caption" numberOfLines={1} className="min-w-0 flex-1 text-right">{title}</Text> : <View className="flex-1" />}
      {rightAction ? <View className="flex-row items-center gap-1.5">{rightAction}</View> : null}
    </View>
  );
}
