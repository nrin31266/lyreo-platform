import type { PropsWithChildren } from 'react';
import { View } from 'react-native';
import { SectionHeader } from './section-header';

export function ListSection({ title, children }: PropsWithChildren<{ title?: string }>) {
  return (
    <View className="gap-2">
      {title ? <SectionHeader title={title} /> : null}
      <View className="overflow-hidden rounded-[20px] border border-border/50 bg-surface">{children}</View>
    </View>
  );
}
