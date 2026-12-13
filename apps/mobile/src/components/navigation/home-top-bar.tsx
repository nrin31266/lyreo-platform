import { Image } from 'expo-image';
import type { ComponentProps } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Avatar } from '@/components/ui/avatar';
import { mascotBrandSources } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';
import { lyreoBrand } from '@/theme';

type HomeTopBarProps = {
  inbox?: React.ReactNode;
  greeting?: string;
  learningContext?: string;
  avatar: Omit<ComponentProps<typeof Avatar>, 'size'>;
  onOpenProfile?: () => void;
};

const avatarSlot = 'h-12 w-12 items-center justify-center rounded-full';

export function HomeTopBar({ learningContext, avatar, inbox, greeting, onOpenProfile }: HomeTopBarProps) {
  const { t } = useTranslation('mobile');
  const profileLabel = t('tabs.profileTitle');
  const portrait = <Avatar {...avatar} />;

  return (
    <View className="min-h-12 flex-row items-center gap-3">
      {greeting ? <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="h3" accessibilityRole="header">{greeting}</Text>
        <View className="flex-row flex-wrap items-center gap-x-1.5">
          <Text variant="caption" className="font-semibold">{lyreoBrand.name}</Text>
          {learningContext ? <Text variant="caption">· {learningContext}</Text> : null}
        </View>
      </View> : <View className="min-w-0 flex-1 flex-row items-center gap-2">
        <Image
          source={mascotBrandSources.symbol}
          style={{ width: 32, height: 32 }}
          contentFit="contain"
          accessible={false}
          importantForAccessibility="no"
        />
        <View className="min-w-0 flex-1">
          <Text variant="h3">{lyreoBrand.name}</Text>
          {learningContext ? <Text variant="caption">{learningContext}</Text> : null}
        </View>
      </View>}
      {inbox}
      {onOpenProfile ? (
        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={avatar.plus ? `${profileLabel}, ${t('entitlement.badges.plus')}` : profileLabel}
          className={avatarSlot}
          onPress={onOpenProfile}
        >
          {portrait}
        </AnimatedPressable>
      ) : (
        <View className={avatarSlot}>{portrait}</View>
      )}
    </View>
  );
}
