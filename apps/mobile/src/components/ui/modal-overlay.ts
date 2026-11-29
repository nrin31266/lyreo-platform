import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, BackHandler, type View } from 'react-native';
import { cancelAnimation, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { motion } from '@/theme';

const overlays: symbol[] = [];
const listeners = new Set<() => void>();
const topOverlay = () => overlays.at(-1);
const notify = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useModalOverlayActive() {
  return useSyncExternalStore(subscribe, () => Boolean(topOverlay()), () => false);
}

export function useModalOverlay(open: boolean, onClose: () => void) {
  const identifier = useRef(Symbol('modal overlay')).current;
  const headingRef = useRef<View>(null);
  const [present, setPresent] = useState(open);
  const visible = open || present;
  const progress = useSharedValue(0);
  const openRef = useRef(open);
  const currentClose = useRef(onClose);
  const topmost = useSyncExternalStore(subscribe, topOverlay, () => undefined) === identifier;

  useLayoutEffect(() => {
    openRef.current = open;
    currentClose.current = onClose;
  }, [open, onClose]);

  const finish = useCallback((entering: boolean) => {
    if (openRef.current !== entering) return;
    if (!entering) {
      setPresent(false);
    } else if (topOverlay() === identifier && headingRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(headingRef.current, 'focus');
    }
  }, [identifier]);

  const close = useCallback(() => {
    if (openRef.current && topOverlay() === identifier) currentClose.current();
  }, [identifier]);

  useLayoutEffect(() => {
    if (!visible) return;
    overlays.push(identifier);
    notify();
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (topOverlay() !== identifier) return false;
      close();
      return true;
    });
    return () => {
      back.remove();
      const index = overlays.indexOf(identifier);
      if (index >= 0) overlays.splice(index, 1);
      notify();
    };
  }, [close, identifier, visible]);

  useEffect(() => {
    if (!visible) return;
    if (open) setPresent(true);
    progress.set(withTiming(open ? 1 : 0, { duration: open ? motion.normal : motion.fast }, (finished) => {
      if (finished) scheduleOnRN(finish, open);
    }));
    return () => cancelAnimation(progress);
  }, [finish, open, progress, visible]);

  return { visible, interactive: open && topmost, headingRef, progress, close };
}
