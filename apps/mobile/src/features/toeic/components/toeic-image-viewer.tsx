import { Portal } from '@rn-primitives/portal';
import { Maximize2, X } from 'lucide-react-native';
import { useCallback, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { useModalOverlay } from '@/components/ui/modal-overlay';
import { getMobileEnv } from '@/config/env';
import { assessmentMediaPath } from '@/features/assessment/assessment-api';
import { AuthImage } from '@/media/auth-image';

export function ToeicImageViewer({
  sessionId,
  assetId,
  previewFit = 'contain',
  aspectRatio = 8 / 5,
  cacheKey,
}: {
  sessionId: string;
  assetId: string;
  previewFit?: 'contain' | 'cover';
  aspectRatio?: number;
  cacheKey?: string;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const [open, setOpen] = useState(false);
  const id = useId();
  const { visible, interactive, close, headingRef } = useModalOverlay(open, () => setOpen(false));
  const { top, bottom } = useSafeAreaInsets();
  const uri = getMobileEnv().coreApiUrl + assessmentMediaPath(sessionId, assetId);
  const scale = useSharedValue(1);
  const start = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const reset = useCallback(() => {
    scale.value = withTiming(1);
    start.value = 1;
    x.value = withTiming(0);
    y.value = withTiming(0);
  }, [scale, start, x, y]);
  const gesture = useMemo(() => {
    const resetWorklet = () => {
      'worklet';
      scale.value = withTiming(1);
      start.value = 1;
      x.value = withTiming(0);
      y.value = withTiming(0);
    };
    const pinch = Gesture.Pinch()
      .onStart(() => {
        'worklet';
        start.value = scale.value;
      })
      .onUpdate(({ scale: gestureScale }) => {
        'worklet';
        scale.value = Math.max(1, Math.min(4, start.value * gestureScale));
      })
      .onEnd(() => {
        'worklet';
        if (scale.value <= 1) resetWorklet();
      });
    const pan = Gesture.Pan()
      .onStart(() => {
        'worklet';
        startX.value = x.value;
        startY.value = y.value;
      })
      .onUpdate(({ translationX, translationY }) => {
        'worklet';
        if (scale.value <= 1) return;
        const limit = (scale.value - 1) * 150;
        x.value = Math.min(limit, Math.max(-limit, startX.value + translationX));
        y.value = Math.min(limit, Math.max(-limit, startY.value + translationY));
      });
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((_event, success) => {
        'worklet';
        if (!success) return;
        if (scale.value > 1) resetWorklet();
        else scale.value = withTiming(2.5);
      });
    return Gesture.Simultaneous(pinch, Gesture.Exclusive(doubleTap, pan));
  }, [scale, start, startX, startY, x, y]);
  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));

  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={t('toeic.zoomImage')} onPress={() => { reset(); setOpen(true); }}
      className="overflow-hidden rounded-lg bg-muted">
      <AuthImage
        uri={uri}
        cacheKey={cacheKey}
        contentFit={previewFit}
        fallbackVariant="cover"
        className="w-full"
        style={{ width: '100%', aspectRatio }}
      />
      <View className="absolute bottom-2 right-2 rounded-md bg-surface p-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon icon={Maximize2} />
      </View>
    </Pressable>
    {visible && <Portal name={id}>
      <View style={[StyleSheet.absoluteFill, { paddingTop: top, paddingBottom: bottom, zIndex: 20 }]}
        accessibilityViewIsModal={interactive} accessibilityElementsHidden={!interactive} onAccessibilityEscape={close}
        className="bg-background">
        <View className="flex-row items-center justify-between px-4" ref={headingRef}>
          <Button size="sm" variant="ghost" onPress={reset}>{t('toeic.resetZoom')}</Button>
          <IconButton accessibilityLabel={t('common:actions.close')} icon={<Icon icon={X} />} onPress={close} />
        </View>
        <GestureDetector gesture={gesture}>
          <View className="flex-1 overflow-hidden" collapsable={false}>
            <Animated.View className="flex-1" style={imageStyle}>
              <AuthImage uri={uri} contentFit="contain" fallbackVariant="cover" className="flex-1" />
            </Animated.View>
          </View>
        </GestureDetector>
      </View>
    </Portal>}
  </>;
}
