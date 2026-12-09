import { Image } from 'expo-image';
import { Crown, User } from 'lucide-react-native';
import { View } from 'react-native';
import { getMobileEnv } from '@/config/env';
import { AuthImage } from '@/media/auth-image';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { learnerAvatarPresets } from './learner-avatar-presets';
import { Text } from './text';

type AvatarProps = {
  name: string;
  uri?: string | null;
  preset?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  plus?: boolean;
};

const sizes = { xs: 24, sm: 32, md: 40, lg: 56 };

function protectedAvatarUri(uri?: string | null) {
  if (!uri || uri.startsWith('file://')) return uri;
  const core = new URL(getMobileEnv().coreApiUrl);
  try {
    const avatar = new URL(uri, core);
    return avatar.origin === core.origin ? avatar.href : null;
  } catch {
    return null;
  }
}

export function Avatar({ name, uri, preset, size = 'md', plus = false }: AvatarProps) {
  const dimension = sizes[size];
  const initials = name.trim().split(/\s+/u).slice(0, 2).map((part) => Array.from(part)[0]).join('').toUpperCase();
  const source = protectedAvatarUri(uri);
  const portrait = preset ? learnerAvatarPresets.get(preset) : undefined;

  return (
    <View className="self-start">
      <View
        className={cn('items-center justify-center overflow-hidden rounded-full bg-secondary', plus && 'border-2 border-accent')}
        style={{ width: dimension, height: dimension }}
      >
        {source ? (
          <AuthImage
            uri={source}
            initials={initials}
            accessibilityLabel={name}
            className="h-full w-full rounded-full border-0 p-0"
            style={{ width: '100%', height: '100%' }}
          />
        ) : portrait ? (
          <Image source={portrait} style={{ width: dimension, height: dimension }} importantForAccessibility="no" />
        ) : initials ? (
          <Text variant={size === 'xs' ? 'micro' : 'body'} className="font-semibold text-secondary-foreground">
            {initials}
          </Text>
        ) : (
          <Icon icon={User} tone="muted" size={dimension / 2} />
        )}
      </View>
      {plus ? (
        <View className="absolute -bottom-1 -right-1 rounded-full border border-surface bg-warning-subtle p-0.5">
          <Icon icon={Crown} tone="warning" size="inline" />
        </View>
      ) : null}
    </View>
  );
}
