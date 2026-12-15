import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/ui/text';
import type { PlaybackPositionListener } from '@/media/types';
import { formatClockMs } from '../personal-api';

export type ExistingSegment = {
  id: string;
  startMs: number;
  endMs: number;
};

type VideoRangeTimelineProps = {
  durationMs: number;
  startMs: number;
  endMs: number;
  minMs: number;
  maxMs: number;
  existingSegments?: ExistingSegment[];
  subscribePosition?: (listener: PlaybackPositionListener) => () => void;
  onChange: (startMs: number, endMs: number) => void;
  onSeek: (atMs: number) => void;
};

const HANDLE_HIT_WIDTH = 44;

export function VideoRangeTimeline({
  durationMs,
  startMs,
  endMs,
  minMs,
  maxMs,
  existingSegments = [],
  subscribePosition,
  onChange,
  onSeek,
}: VideoRangeTimelineProps) {
  const safeDuration = Math.max(1, durationMs);
  const trackWidthSv = useSharedValue(0);
  const startSv = useSharedValue(startMs);
  const endSv = useSharedValue(endMs);
  const originStartSv = useSharedValue(startMs);
  const originEndSv = useSharedValue(endMs);
  const playheadSv = useSharedValue(startMs);
  const draggingSv = useSharedValue(false);
  const lastPreviewSecSv = useSharedValue(-1);
  const isDraggingRef = useRef(false);

  useEffect(() => {
    if (isDraggingRef.current) return;
    startSv.set(startMs);
    endSv.set(endMs);
  }, [endMs, endSv, startMs, startSv]);

  useEffect(() => {
    if (!subscribePosition) return;
    return subscribePosition((ms) => {
      playheadSv.set(Math.max(0, Math.min(safeDuration, ms)));
    });
  }, [playheadSv, safeDuration, subscribePosition]);

  const fireStartHaptic = useCallback(() => {
    isDraggingRef.current = true;
    void Haptics.selectionAsync().catch(() => undefined);
  }, []);

  const previewRange = useCallback((nextStart: number, nextEnd: number) => {
    onChange(nextStart, nextEnd);
  }, [onChange]);

  const commitRange = useCallback((nextStart: number, nextEnd: number) => {
    isDraggingRef.current = false;
    onChange(nextStart, nextEnd);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }, [onChange]);

  const cancelDrag = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  const handleTapSeek = useCallback((atMs: number) => {
    onSeek(atMs);
    void Haptics.selectionAsync().catch(() => undefined);
  }, [onSeek]);

  const startPan = useMemo(() => Gesture.Pan()
    .withTestId('range-handle-start')
    .minDistance(2)
    .activeOffsetX([-3, 3])
    .failOffsetY([-16, 16])
    .onStart(() => {
      draggingSv.set(true);
      originStartSv.set(startSv.get());
      originEndSv.set(endSv.get());
      lastPreviewSecSv.set(Math.round(startSv.get() / 1000));
      scheduleOnRN(fireStartHaptic);
    })
    .onUpdate((event) => {
      const width = trackWidthSv.get();
      if (width <= 0) return;
      const deltaMs = (event.translationX / width) * safeDuration;
      const curEnd = originEndSv.get();
      const lower = Math.max(0, curEnd - maxMs);
      const upper = Math.max(lower, curEnd - minMs);
      const nextStart = Math.round(Math.max(lower, Math.min(upper, originStartSv.get() + deltaMs)));
      startSv.set(nextStart);
      const sec = Math.round(nextStart / 1000);
      if (sec !== lastPreviewSecSv.get()) {
        lastPreviewSecSv.set(sec);
        scheduleOnRN(previewRange, nextStart, curEnd);
      }
    })
    .onEnd(() => {
      draggingSv.set(false);
      scheduleOnRN(commitRange, startSv.get(), endSv.get());
    })
    .onFinalize(() => {
      draggingSv.set(false);
      scheduleOnRN(cancelDrag);
    }), [cancelDrag, commitRange, draggingSv, endSv, fireStartHaptic, lastPreviewSecSv, maxMs, minMs, originEndSv, originStartSv, previewRange, safeDuration, startSv, trackWidthSv]);

  const endPan = useMemo(() => Gesture.Pan()
    .withTestId('range-handle-end')
    .minDistance(2)
    .activeOffsetX([-3, 3])
    .failOffsetY([-16, 16])
    .onStart(() => {
      draggingSv.set(true);
      originStartSv.set(startSv.get());
      originEndSv.set(endSv.get());
      lastPreviewSecSv.set(Math.round(endSv.get() / 1000));
      scheduleOnRN(fireStartHaptic);
    })
    .onUpdate((event) => {
      const width = trackWidthSv.get();
      if (width <= 0) return;
      const deltaMs = (event.translationX / width) * safeDuration;
      const curStart = originStartSv.get();
      const lower = Math.min(safeDuration, curStart + minMs);
      const upper = Math.min(safeDuration, curStart + maxMs);
      const nextEnd = Math.round(Math.max(lower, Math.min(upper, originEndSv.get() + deltaMs)));
      endSv.set(nextEnd);
      const sec = Math.round(nextEnd / 1000);
      if (sec !== lastPreviewSecSv.get()) {
        lastPreviewSecSv.set(sec);
        scheduleOnRN(previewRange, curStart, nextEnd);
      }
    })
    .onEnd(() => {
      draggingSv.set(false);
      scheduleOnRN(commitRange, startSv.get(), endSv.get());
    })
    .onFinalize(() => {
      draggingSv.set(false);
      scheduleOnRN(cancelDrag);
    }), [cancelDrag, commitRange, draggingSv, endSv, fireStartHaptic, lastPreviewSecSv, maxMs, minMs, originEndSv, originStartSv, previewRange, safeDuration, startSv, trackWidthSv]);

  const windowPan = useMemo(() => Gesture.Pan()
    .withTestId('range-window')
    .minDistance(4)
    .activeOffsetX([-6, 6])
    .failOffsetY([-12, 12])
    .onStart(() => {
      draggingSv.set(true);
      originStartSv.set(startSv.get());
      originEndSv.set(endSv.get());
      lastPreviewSecSv.set(Math.round(startSv.get() / 1000));
      scheduleOnRN(fireStartHaptic);
    })
    .onUpdate((event) => {
      const width = trackWidthSv.get();
      if (width <= 0) return;
      const span = Math.max(minMs, originEndSv.get() - originStartSv.get());
      const deltaMs = (event.translationX / width) * safeDuration;
      const nextStart = Math.round(Math.max(0, Math.min(safeDuration - span, originStartSv.get() + deltaMs)));
      const nextEnd = nextStart + span;
      startSv.set(nextStart);
      endSv.set(nextEnd);
      const sec = Math.round(nextStart / 1000);
      if (sec !== lastPreviewSecSv.get()) {
        lastPreviewSecSv.set(sec);
        scheduleOnRN(previewRange, nextStart, nextEnd);
      }
    })
    .onEnd(() => {
      draggingSv.set(false);
      scheduleOnRN(commitRange, startSv.get(), endSv.get());
    })
    .onFinalize(() => {
      draggingSv.set(false);
      scheduleOnRN(cancelDrag);
    }), [cancelDrag, commitRange, draggingSv, endSv, fireStartHaptic, lastPreviewSecSv, minMs, originEndSv, originStartSv, previewRange, safeDuration, startSv, trackWidthSv]);

  const trackTap = useMemo(() => Gesture.Tap()
    .onEnd((event, success) => {
      if (!success) return;
      const width = trackWidthSv.get();
      if (width <= 0) return;
      const ratio = Math.max(0, Math.min(1, event.x / width));
      const targetMs = Math.round(ratio * safeDuration);
      playheadSv.set(targetMs);
      scheduleOnRN(handleTapSeek, targetMs);
    }), [handleTapSeek, playheadSv, safeDuration, trackWidthSv]);

  const selectionStyle = useAnimatedStyle(() => {
    const width = trackWidthSv.get();
    if (width <= 0) return { left: 0, width: 0 };
    const left = (startSv.get() / safeDuration) * width;
    const right = (endSv.get() / safeDuration) * width;
    return {
      left,
      width: Math.max(6, right - left),
    };
  });

  const startHandleStyle = useAnimatedStyle(() => {
    const width = trackWidthSv.get();
    const x = width > 0 ? (startSv.get() / safeDuration) * width : 0;
    return {
      transform: [{ translateX: x - HANDLE_HIT_WIDTH / 2 }],
    };
  });

  const endHandleStyle = useAnimatedStyle(() => {
    const width = trackWidthSv.get();
    const x = width > 0 ? (endSv.get() / safeDuration) * width : 0;
    return {
      transform: [{ translateX: x - HANDLE_HIT_WIDTH / 2 }],
    };
  });

  const playheadStyle = useAnimatedStyle(() => {
    const width = trackWidthSv.get();
    const x = width > 0 ? (playheadSv.get() / safeDuration) * width : 0;
    return {
      transform: [{ translateX: x }],
    };
  });

  return (
    <View className="gap-1">
      <View
        className="relative h-10 justify-center"
        onLayout={(event) => {
          trackWidthSv.set(event.nativeEvent.layout.width);
        }}
      >
        <GestureDetector gesture={trackTap}>
          <View className="relative h-7 overflow-hidden rounded-lg border border-border bg-muted/75">
            {existingSegments.map((seg) => {
              const left = Math.min(100, Math.max(0, (100 * seg.startMs) / safeDuration));
              const width = Math.min(100 - left, Math.max(1.5, (100 * Math.max(0, seg.endMs - seg.startMs)) / safeDuration));
              return (
                <View
                  key={seg.id}
                  pointerEvents="none"
                  className="absolute bottom-0 top-0 bg-info/35"
                  style={{ left: `${left}%`, width: `${width}%` }}
                />
              );
            })}
            <Animated.View
              pointerEvents="none"
              className="absolute bottom-0 top-0 border-y-2 border-primary bg-primary/25"
              style={selectionStyle}
            />
            <Animated.View
              pointerEvents="none"
              className="absolute bottom-0 top-0 w-0.5 bg-foreground"
              style={playheadStyle}
            />
          </View>
        </GestureDetector>

        <GestureDetector gesture={windowPan}>
          <Animated.View
            accessibilityRole="adjustable"
            accessibilityLabel="range-window"
            className="absolute bottom-1 top-1"
            style={selectionStyle}
          />
        </GestureDetector>

        <GestureDetector gesture={startPan}>
          <Animated.View
            accessibilityRole="adjustable"
            accessibilityLabel="range-start"
            className="absolute bottom-0 top-0 w-[44px] items-center justify-center"
            style={startHandleStyle}
          >
            <View className="h-8 w-3 items-center justify-center rounded-full border border-surface bg-primary shadow-sm">
              <View className="h-3 w-0.5 rounded-full bg-primary-foreground" />
            </View>
          </Animated.View>
        </GestureDetector>

        <GestureDetector gesture={endPan}>
          <Animated.View
            accessibilityRole="adjustable"
            accessibilityLabel="range-end"
            className="absolute bottom-0 top-0 w-[44px] items-center justify-center"
            style={endHandleStyle}
          >
            <View className="h-8 w-3 items-center justify-center rounded-full border border-surface bg-primary shadow-sm">
              <View className="h-3 w-0.5 rounded-full bg-primary-foreground" />
            </View>
          </Animated.View>
        </GestureDetector>
      </View>

      <View className="flex-row items-center justify-between">
        <Text variant="micro" numeric className="text-muted-foreground">0:00</Text>
        <Text variant="micro" numeric className="text-muted-foreground">{formatClockMs(safeDuration / 2)}</Text>
        <Text variant="micro" numeric className="text-muted-foreground">{formatClockMs(safeDuration)}</Text>
      </View>
    </View>
  );
}
