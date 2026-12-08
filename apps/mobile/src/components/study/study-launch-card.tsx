import { Link, type Href } from 'expo-router';
import { ArrowRight } from 'lucide-react-native';
import { View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { Mascot, type MascotMood } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';

type StudyLaunchCardProps = {
  href: Href;
  title: string;
  action: string;
  mascot: MascotMood;
};

export function StudyLaunchCard({ href, title, action, mascot }: StudyLaunchCardProps) {
  return (
    <Link href={href} asChild>
      <AnimatedPressable
        accessibilityRole="link"
        accessibilityLabel={action}
        accessibilityHint={title}
        haptic
        className="min-h-12 gap-2.5 rounded-2xl border border-primary/20 bg-primary-subtle p-3.5 active:opacity-85"
      >
        <View className="flex-row items-center gap-3">
          <Text variant="h2" className="min-w-0 flex-1 text-primary-subtle-foreground">{title}</Text>
          <Mascot mood={mascot} size="sm" />
        </View>
        <View className="flex-row items-center gap-2 border-t border-primary/20 pt-2">
          <Text className="min-w-0 flex-1 text-sm font-semibold text-primary-subtle-foreground">{action}</Text>
          <Icon icon={ArrowRight} tone="primary" />
        </View>
      </AnimatedPressable>
    </Link>
  );
}
