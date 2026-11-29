import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import { motion } from '@/theme';
import type { ProgressTone } from './progress-bar';
import { Text } from './text';
import { useSafeThemeColors } from './use-safe-theme';

type ProgressRingProps = {
  value: number;
  label?: string;
  size?: number;
  tone?: ProgressTone;
  accessibilityLabel?: string;
};

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export function ProgressRing({ value, label, size = 64, tone = 'primary', accessibilityLabel }: ProgressRingProps) {
  const colors = useSafeThemeColors();
  const percent = Math.round(Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0)));
  const stroke = Math.max(2, Math.round(size / 16));
  const fontSize = Math.min(30, Math.max(10, Math.round(size * 0.22)));
  const center = size / 2;
  const radius = center - stroke / 2;
  const length = 2 * Math.PI * radius;
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withTiming(percent / 100, { duration: motion.normal }));
  }, [percent, progress]);
  const arc = useAnimatedProps(() => ({
    strokeDashoffset: length * (1 - progress.get()),
    strokeOpacity: progress.get() === 0 ? 0 : 1,
  }));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      className="items-center gap-1"
    >
      <View className="items-center justify-center" style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle cx={center} cy={center} r={radius} fill="none" stroke={colors.muted} strokeWidth={stroke} />
          <AnimatedCircle
            animatedProps={arc}
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={colors[tone]}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={[length, length]}
            rotation={-90}
            originX={center}
            originY={center}
          />
        </Svg>
        <Text numeric className="font-semibold" style={{ fontSize, lineHeight: fontSize + 4 }}>{percent}%</Text>
      </View>
      {label ? <Text variant="micro" className="text-center">{label}</Text> : null}
    </View>
  );
}
