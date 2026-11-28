import { useRouter } from 'expo-router';
import { ArrowLeft } from 'lucide-react-native';
import { Pressable } from 'react-native';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';

type BackButtonProps = {
  label: string;
  className?: string;
};

export function BackButton({ label, className }: BackButtonProps) {
  const router = useRouter();
  const displayLabel = label.replace(/^←\s*/, '');

  return (
    <Pressable
      accessibilityRole="button"
      className={cn('min-h-12 flex-row items-center gap-1.5 self-start', className)}
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace(APP_ROUTES.tabs.home);
      }}
    >
      <Icon icon={ArrowLeft} tone="primary" size={18} />
      <Text className="font-bold text-primary">{displayLabel}</Text>
    </Pressable>
  );
}
