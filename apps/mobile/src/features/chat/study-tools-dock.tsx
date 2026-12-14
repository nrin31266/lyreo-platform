import AsyncStorage from '@react-native-async-storage/async-storage';
import { Book, ChevronLeft, ChevronRight, Gift, MessageCircleQuestion, Target } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { useKeyboardState } from 'react-native-keyboard-controller';
import Animated, { cancelAnimation, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { getTabBarSizing } from '@/components/navigation/modern-tab-bar';
import { Icon } from '@/components/ui/icon';
import { useModalOverlayActive } from '@/components/ui/modal-overlay';
import {
  dockBounds, dockPreferenceKey, edgeFill, handleSize, menuFrame, readPosition, shiftPosition,
  snapPosition, tabHeight, tabWidth,
  type DockBounds, type DockPosition,
} from './study-tools';

type Actions = { onAsk: () => void; onLookup: () => void; onMissions?: () => void; claimableCount?: number };

export function StudyToolsDock({
  inTabs,
  position,
  expanded,
  onExpandedChange,
  onPositionChange,
  onHydrate,
  shouldHydrate,
  onAsk,
  onLookup,
  onMissions,
  claimableCount = 0,
}: Actions & {
  inTabs: boolean;
  position: DockPosition;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onPositionChange: (position: DockPosition) => void;
  onHydrate: (position: DockPosition) => void;
  shouldHydrate: boolean;
}) {
  const keyboard = useKeyboardState(state => state.isVisible);
  const modal = useModalOverlayActive();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bounds = useMemo(() => dockBounds(width, height, insets, inTabs
    ? getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom).height : 0),
  [fontScale, height, insets, inTabs, width]);

  useEffect(() => {
    if (!shouldHydrate) return;
    let current = true;
    void AsyncStorage.getItem(dockPreferenceKey).then(value => {
      if (current) onHydrate(readPosition(value));
    }).catch(() => undefined);
    return () => { current = false; };
  }, [onHydrate, shouldHydrate]);

  if (keyboard || modal || !bounds) return null;
  return (
    <DockHandle
      bounds={bounds}
      position={position}
      expanded={expanded}
      setExpanded={onExpandedChange}
      move={onPositionChange}
      onAsk={onAsk}
      onLookup={onLookup}
      onMissions={onMissions}
      claimableCount={claimableCount}
    />
  );
}

function DockHandle({ bounds, position, expanded, setExpanded, move, onAsk, onLookup, onMissions, claimableCount = 0 }: Actions & {
  bounds: DockBounds;
  position: DockPosition;
  expanded: boolean;
  setExpanded: (expanded: boolean) => void;
  move: (position: DockPosition) => void;
}) {
  const { t } = useTranslation('mobile');
  const reduced = useReducedMotion();
  const [menuHeight, setMenuHeight] = useState(148);
  const startX = bounds[position.side];
  const startY = bounds.top + (bounds.bottom - bounds.top) * position.fraction;
  const x = useSharedValue(startX);
  const y = useSharedValue(startY);
  const originX = useSharedValue(startX);
  const originY = useSharedValue(startY);
  const duration = reduced ? 0 : 160;
  const released = useRef<DockPosition | null>(null);
  const commitDrag = useCallback((next: DockPosition) => {
    // The UI thread already started snapping. Do not restart that animation on commit.
    released.current = next;
    move(next);
  }, [move]);
  useEffect(() => {
    const snapped = released.current === position;
    released.current = null;
    if (snapped) return;
    x.set(withTiming(startX, { duration }));
    y.set(withTiming(startY, { duration }));
  }, [duration, position, startX, startY, x, y]);

  useEffect(() => {
    if (!expanded) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setExpanded(false);
      return true;
    });
    return () => listener.remove();
  }, [expanded, setExpanded]);

  const pan = useMemo(() => Gesture.Pan().withTestId('study-tools-handle').enabled(!expanded).minDistance(8)
    .onStart(() => {
      cancelAnimation(x);
      cancelAnimation(y);
      originX.set(Math.max(bounds.left, Math.min(bounds.right, x.get())));
      originY.set(Math.max(bounds.top, Math.min(bounds.bottom, y.get())));
    })
    .onUpdate(event => {
      x.set(Math.max(bounds.left, Math.min(bounds.right, originX.get() + event.translationX)));
      y.set(Math.max(bounds.top, Math.min(bounds.bottom, originY.get() + event.translationY)));
    })
    .onEnd((event, success) => {
      if (!success) return;
      // Fast swipes can finish before the last update frame is delivered.
      const next = snapPosition(originX.get() + event.translationX, originY.get() + event.translationY, bounds);
      x.set(withTiming(bounds[next.side], { duration }));
      y.set(bounds.top + (bounds.bottom - bounds.top) * next.fraction);
      scheduleOnRN(commitDrag, next);
    })
    .onFinalize((_event, success) => {
      if (!success) {
        x.set(withTiming(startX, { duration }));
        y.set(withTiming(startY, { duration }));
      }
    }), [bounds, commitDrag, duration, expanded, originX, originY, startX, startY, x, y]);
  // Clamp the rendered coordinates as well as drag updates: rotations and split
  // view resize the safe rectangle before an in-flight snap can finish.
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: Math.max(bounds.left, Math.min(bounds.right, x.get())) },
      { translateY: Math.max(bounds.top, Math.min(bounds.bottom, y.get())) },
    ],
  }));
  const left = position.side === 'left';
  const edge = edgeFill(bounds, position.side);
  const hideOffset = edge ? (left ? -edge.width : edge.width) : 0;
  // Move the lip fully offscreen while detached. Opacity alone would leave an
  // invisible tap target behind when a drag or a side change is in progress.
  const edgeStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: hideOffset * Math.min(1, Math.abs(x.get() - startX) / 8) },
      { translateY: Math.max(bounds.top, Math.min(bounds.bottom, y.get())) },
    ],
  }));
  const action = (name: string) => {
    if (name === 'flip' || name === 'up' || name === 'down') move(shiftPosition(position, name));
  };
  const toggleLabel = t(expanded ? 'studyTools.close' : 'studyTools.open');
  const controls = [
    { name: 'up', label: t('studyTools.up') },
    { name: 'flip', label: t(left ? 'studyTools.toRight' : 'studyTools.toLeft') },
    { name: 'down', label: t('studyTools.down') },
  ];

  return <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 2 }]}>
    {!expanded && edge ? <Animated.View testID="study-tools-edge" pointerEvents="box-none" accessible={false}
      importantForAccessibility="no" className="absolute bg-primary/85"
      style={[{ top: (handleSize - tabHeight) / 2, height: tabHeight, ...edge }, edgeStyle]}>
      {/* A tap on the visible lip must not open an unrelated card underneath.
          No pan handler, gesture exclusion rect, or second accessibility target. */}
      <Pressable testID="study-tools-edge-tap" accessible={false} importantForAccessibility="no"
        focusable={false} pressRetentionOffset={0} style={StyleSheet.absoluteFill} onPress={() => setExpanded(true)} />
    </Animated.View> : null}
    {!expanded ? <GestureDetector gesture={pan}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: handleSize, height: handleSize }, style]}>
        <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} accessibilityHint={t('studyTools.hint')}
          accessibilityState={{ expanded: false }} accessibilityActions={controls}
          onAccessibilityAction={event => action(event.nativeEvent.actionName)}
          onPress={() => setExpanded(true)}
          className={left ? 'flex-1 items-start justify-center' : 'flex-1 items-end justify-center'}>
          <View testID="study-tools-tab" pointerEvents="none"
            className={left ? 'items-center justify-center rounded-r-full bg-primary/85' : 'items-center justify-center rounded-l-full bg-primary/85'}
            style={{ width: tabWidth, height: tabHeight }}>
            <Icon icon={left ? ChevronRight : ChevronLeft} size={14} tone="primaryForeground" accessible={false} />
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector> : null}
    {expanded ? <Animated.View testID="study-tools-menu" entering={!reduced && FadeIn?.duration ? FadeIn.duration(130) : undefined}
      onLayout={event => setMenuHeight(event.nativeEvent.layout.height)}
      className="absolute overflow-hidden rounded-full border border-border/70 bg-surface-elevated/90 p-1"
      style={{ ...menuFrame(bounds, position, menuHeight), elevation: 4 }}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false} showsVerticalScrollIndicator={false}>
        <View className="items-center gap-0.5">
          <Pressable accessibilityRole="button" accessibilityLabel={t('chat.askAi')}
            hitSlop={4} onPress={onAsk}
            className="h-8 w-8 items-center justify-center rounded-full active:bg-muted">
            <Icon icon={MessageCircleQuestion} size={17} tone="primary" accessible={false} />
          </Pressable>
          <View className="h-px w-5 bg-border/60" />
          <Pressable accessibilityRole="button" accessibilityLabel={t('studyTools.lookup')}
            hitSlop={4} onPress={onLookup}
            className="h-8 w-8 items-center justify-center rounded-full active:bg-muted">
            <Icon icon={Book} size={17} tone="primary" accessible={false} />
          </Pressable>
          {onMissions ? (
            <>
              <View className="h-px w-5 bg-border/60" />
              <Pressable accessibilityRole="button" accessibilityLabel={t('rewards.missions')}
                hitSlop={4} onPress={onMissions}
                className={claimableCount > 0
                  ? 'h-8 w-8 items-center justify-center rounded-full bg-primary-subtle active:opacity-80'
                  : 'h-8 w-8 items-center justify-center rounded-full active:bg-muted'}>
                <Icon icon={claimableCount > 0 ? Gift : Target} size={17} tone="primary" accessible={false} />
              </Pressable>
            </>
          ) : null}
          <View className="h-px w-5 bg-border/60" />
          <Pressable accessibilityRole="button" accessibilityLabel={t('studyTools.close')}
            hitSlop={4} onPress={() => setExpanded(false)}
            className="h-8 w-8 items-center justify-center rounded-full active:bg-muted">
            <Icon icon={left ? ChevronLeft : ChevronRight} size={16} tone="muted" accessible={false} />
          </Pressable>
        </View>
      </ScrollView>
    </Animated.View> : null}
  </View>;
}
