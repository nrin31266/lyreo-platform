import AsyncStorage from '@react-native-async-storage/async-storage';
import { ArrowDown, ArrowLeftRight, ArrowUp, BookOpen, ChevronLeft, ChevronRight, MessageCircleQuestion, X } from 'lucide-react-native';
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
import { IconButton } from '@/components/ui/icon-button';
import { useModalOverlayActive } from '@/components/ui/modal-overlay';
import { Text } from '@/components/ui/text';
import {
  defaultPosition, dockBounds, dockPreferenceKey, edgeFill, handleSize, menuFrame, readPosition, shiftPosition,
  snapPosition, tabHeight, tabWidth,
  type DockBounds, type DockPosition,
} from './study-tools';

type Actions = { onAsk: () => void; onLookup: () => void };

export function StudyToolsDock({ routeKey, inTabs, onAsk, onLookup }: Actions & { routeKey: string; inTabs: boolean }) {
  const keyboard = useKeyboardState(state => state.isVisible);
  const modal = useModalOverlayActive();
  const { width, height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bounds = useMemo(() => dockBounds(width, height, insets, inTabs
    ? getTabBarSizing(width - insets.left - insets.right, fontScale, insets.bottom).height : 0),
  [fontScale, height, insets, inTabs, width]);
  const [position, setPosition] = useState(defaultPosition);
  const edited = useRef(false);
  useEffect(() => {
    let current = true;
    void AsyncStorage.getItem(dockPreferenceKey).then(value => {
      if (current && !edited.current) setPosition(readPosition(value));
    }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  const move = useCallback((value: DockPosition) => {
    edited.current = true;
    setPosition(value);
    // Device preference only. No learner identity, path, search, prompt or session is persisted.
    void AsyncStorage.setItem(dockPreferenceKey, JSON.stringify({ side: value.side, fraction: value.fraction }))
      .catch(() => undefined);
  }, []);

  if (keyboard || modal || !bounds) return null;
  // A changed route, keyboard or blocking overlay discards the open menu, not its preferred position.
  return <DockHandle key={routeKey} bounds={bounds} position={position} move={move} onAsk={onAsk} onLookup={onLookup} />;
}

function DockHandle({ bounds, position, move, onAsk, onLookup }: Actions & {
  bounds: DockBounds;
  position: DockPosition;
  move: (position: DockPosition) => void;
}) {
  const { t } = useTranslation('mobile');
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const [menuHeight, setMenuHeight] = useState(156);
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
  }, [expanded]);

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
  const hideOffset = left ? -edge.width : edge.width;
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
    { name: 'up', label: t('studyTools.up'), icon: ArrowUp, disabled: position.fraction <= 0 },
    { name: 'flip', label: t(left ? 'studyTools.toRight' : 'studyTools.toLeft'), icon: ArrowLeftRight, disabled: false },
    { name: 'down', label: t('studyTools.down'), icon: ArrowDown, disabled: position.fraction >= 1 },
  ];

  return <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { zIndex: 2 }]}
    accessibilityViewIsModal={expanded} onAccessibilityEscape={() => setExpanded(false)}>
    {expanded ? <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill}
      onPress={() => setExpanded(false)} /> : null}
    {!expanded ? <Animated.View testID="study-tools-edge" pointerEvents="box-none" accessible={false}
      importantForAccessibility="no" className="absolute bg-primary"
      style={[{ top: (handleSize - tabHeight) / 2, height: tabHeight, ...edge }, edgeStyle]}>
      {/* A tap on the visible lip must not open an unrelated card underneath.
          No pan handler, gesture exclusion rect, or second accessibility target. */}
      <Pressable testID="study-tools-edge-tap" accessible={false} importantForAccessibility="no"
        focusable={false} pressRetentionOffset={0} style={StyleSheet.absoluteFill} onPress={() => setExpanded(true)} />
    </Animated.View> : null}
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: handleSize, height: handleSize }, style]}>
        <Pressable accessibilityRole="button" accessibilityLabel={toggleLabel} accessibilityHint={t('studyTools.hint')}
          accessibilityState={{ expanded }} accessibilityActions={controls.map(({ name, label }) => ({ name, label }))}
          onAccessibilityAction={event => action(event.nativeEvent.actionName)}
          onPress={() => setExpanded(value => !value)}
          className={left ? 'flex-1 items-start justify-center' : 'flex-1 items-end justify-center'}>
          <View pointerEvents="none" className="items-center justify-center rounded-md bg-primary"
            style={{ width: expanded ? 28 : tabWidth, height: tabHeight }}>
            <View style={{ transform: [{ translateX: expanded ? 0 : left ? -5 : 5 }] }}>
              <Icon icon={expanded ? X : left ? ChevronRight : ChevronLeft} tone="primaryForeground" accessible={false} />
            </View>
          </View>
        </Pressable>
      </Animated.View>
    </GestureDetector>
    {expanded ? <Animated.View testID="study-tools-menu" entering={!reduced && FadeIn?.duration ? FadeIn.duration(130) : undefined}
      onLayout={event => setMenuHeight(event.nativeEvent.layout.height)}
      className="absolute overflow-hidden rounded-xl border border-border bg-surface-elevated"
      style={{ ...menuFrame(bounds, position, menuHeight), elevation: 6 }}>
      <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
        {[
          { label: t('chat.askAi'), icon: MessageCircleQuestion, open: onAsk },
          { label: t('studyTools.lookup'), icon: BookOpen, open: onLookup },
        ].map(({ label, icon, open }) => (
          <Pressable key={label} accessibilityRole="button" onPress={() => { setExpanded(false); open(); }}
            className="min-h-12 flex-row items-center gap-3 border-b border-border/60 px-3 py-2 active:bg-muted">
            <Icon icon={icon} tone="primary" accessible={false} />
            <Text className="min-w-0 flex-1 font-semibold">{label}</Text>
          </Pressable>
        ))}
        <View className="flex-row items-center justify-evenly">
          {controls.map(({ name, label, icon, disabled }) => <IconButton key={name} accessibilityLabel={label}
            accessibilityState={{ disabled }} disabled={disabled} onPress={() => action(name)}
            icon={<Icon icon={icon} size="inline" tone="muted" accessible={false} />} />)}
        </View>
      </ScrollView>
    </Animated.View> : null}
  </View>;
}
