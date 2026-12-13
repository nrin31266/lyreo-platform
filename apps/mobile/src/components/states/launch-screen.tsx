import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { mascotBrandSources } from '@/components/ui/mascot';
import { LoadingState } from './loading-state';

// Keep the same mark and center point as expo-splash-screen, even when
// the translated status wraps. Never delay navigation to show a spinner.
export function LaunchScreen() {
  const { t } = useTranslation('mobile');
  const [showProgress, setShowProgress] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setShowProgress(true), 400);
    return () => clearTimeout(timer);
  }, []);

  return (
    <View className="flex-1 items-center bg-background">
      <View className="flex-1" />
      <Image
        testID="launch-mark"
        source={mascotBrandSources.head}
        contentFit="contain"
        transition={0}
        accessible={false}
        importantForAccessibility="no"
        style={{ width: 112, height: 112 }}
      />
      <View className="w-full flex-1 px-4">
        {showProgress ? <LoadingState label={t('account.gateLoading')} /> : null}
      </View>
    </View>
  );
}
