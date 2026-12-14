import { type Href, useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

type BackButtonProps = {
  label: string;
  className?: string;
  fallbackHref?: Href;
  onPress?: () => void;
};

export function BackButton({ label, className, fallbackHref = APP_ROUTES.tabs.home, onPress }: BackButtonProps) {
  const router = useRouter();
  const displayLabel = label.replace(/^←\s*/, '');

  return (
    <Pressable
      accessibilityRole="button"
      hitSlop={8}
      className={cn('min-h-12 flex-row items-center gap-1.5 self-start active:opacity-60', className)}
      onPress={() => {
        if (onPress) {
          onPress();
          return;
        }
        if (router.canGoBack()) router.back();
        else router.replace(fallbackHref);
      }}
    >
      <Icon icon={ArrowLeft} tone="primary" />
      <Text className="font-bold text-primary">{displayLabel}</Text>
    </Pressable>
  );
}
