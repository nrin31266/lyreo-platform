import { BriefcaseBusiness, Check, ChevronRight, Circle, CircleHelp, ClipboardCheck, Compass, MessagesSquare } from 'lucide-react-native';
import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, useWindowDimensions, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { layout } from '@/theme';
import { DAILY_MINUTES_PRESETS, TOEIC_SCORE_PRESETS, type OnboardingGoal, type OnboardingLevel } from './validation';

const goalIcons = {
  CONVERSATION: MessagesSquare,
  WORK: BriefcaseBusiness,
  TOEIC: ClipboardCheck,
  UNDECIDED: Compass,
};

export function PlanChoice({ label, description, goal, level, selected, first, onPress }: {
  label: string;
  description: string;
  goal?: OnboardingGoal;
  level?: OnboardingLevel;
  selected: boolean;
  first: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation('mobile');
  const code = level && level !== 'UNKNOWN' ? level : undefined;
  const sample = code ? t(`onboarding.levelExamples.${code}`) : null;
  return (
    <AnimatedPressable accessibilityRole="radio" accessibilityLabel={[label, description, sample].filter(Boolean).join('. ')}
      accessibilityState={{ checked: selected }} onPress={onPress}
      className={cn('min-h-12 flex-row items-center gap-3 px-3', goal ? 'py-3' : 'py-1.5',
        !first && 'border-t border-border', selected && 'bg-primary-subtle')}>
      {goal ? <Icon icon={goalIcons[goal]} tone={selected ? 'primary' : 'muted'} /> : null}
      {code ? <Text numeric className="min-w-8 text-lg font-semibold text-primary">{code}</Text> : null}
      {level === 'UNKNOWN' ? <View className="min-w-8"><Icon icon={CircleHelp} tone="muted" size={21} /></View> : null}
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className={cn('font-semibold', selected && 'text-primary-subtle-foreground')}>{sample ? description : label}</Text>
        <Text variant="caption" className={selected ? 'text-primary-subtle-foreground' : undefined}>{sample ?? description}</Text>
      </View>
      {selected ? (
        <View className="h-5 w-5 items-center justify-center rounded-full bg-primary">
          <Icon icon={Check} tone="primaryForeground" size={14} strokeWidth={3} />
        </View>
      ) : <Icon icon={Circle} tone="muted" size={19} strokeWidth={1.5} />}
    </AnimatedPressable>
  );
}

export function PlanTarget({ kind, value, error, disabled, onChange, children }: {
  error?: string;
  children: (focus: boolean, change: (value: string) => void) => ReactNode;
  kind: 'score' | 'minutes';
  value: number | null;
  disabled?: boolean;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation('mobile');
  const { fontScale } = useWindowDimensions();
  const minutes = kind === 'minutes';
  const values = minutes ? DAILY_MINUTES_PRESETS : TOEIC_SCORE_PRESETS;
  const [editing, setEditing] = useState(false);
  // Keep the field mounted as someone types a preset prefix, e.g. 15 → 150.
  const custom = editing || !!error || !values.some(preset => value === preset);
  return (
    <View className="gap-2">
      <View className="min-h-12 flex-row flex-wrap content-center items-center justify-between gap-x-2">
        <Text className="shrink font-semibold">{t(minutes ? 'onboarding.dailyMinutesCustom' : 'onboarding.toeicTargetTitle')}</Text>
        {!custom ? (
          <Button variant="ghost" className="px-0" labelClassName="text-primary text-sm"
            disabled={disabled} onPress={() => setEditing(true)}>{t('onboarding.customize')}</Button>
        ) : null}
      </View>
      <View accessibilityRole="radiogroup" accessibilityLabel={t(minutes ? 'onboarding.minutePresets' : 'onboarding.scorePresets')}
        className="flex-row flex-wrap overflow-hidden rounded-md border border-border bg-surface">
        {values.map((preset, index) => {
          const selected = value === preset;
          return (
            <AnimatedPressable key={preset} accessibilityRole="radio" disabled={disabled}
              accessibilityLabel={minutes ? t('onboarding.minuteOption', { minutes: preset }) : String(preset)}
              accessibilityState={{ checked: selected, disabled }}
              className={cn('min-h-12 grow items-center justify-center px-1 py-1.5', index > 0 && 'border-l border-border',
                fontScale >= layout.largeTextScale ? 'min-w-20' : 'min-w-12', selected && 'bg-primary', disabled && 'opacity-60')}
              onPress={() => { Keyboard.dismiss(); setEditing(false); onChange(String(preset)); }}>
              <Text numeric className={cn('font-semibold', selected && 'text-primary-foreground')}>{preset}</Text>
            </AnimatedPressable>
          );
        })}
      </View>
      {custom ? children(editing, text => { setEditing(true); onChange(text); }) : null}
    </View>
  );
}

export function WeeklyPlan({ dailyMinutes }: { dailyMinutes: number }) {
  const { t } = useTranslation('mobile');
  const total = 7 * dailyMinutes;
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const duration = hours === 0 ? t('onboarding.weekMinutes', { minutes })
    : minutes === 0 ? t('onboarding.weekHours', { hours })
    : t('onboarding.weekDuration', { hours, minutes });
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-border pb-3">
      <Text className="text-sm text-muted-foreground">{t('onboarding.weekPlan')}</Text>
      <Text accessibilityLiveRegion="polite" numeric className="font-semibold text-primary">{duration}</Text>
    </View>
  );
}

export function ReviewRow({ label, answer, disabled, onEdit }: {
  label: string; answer: string; disabled: boolean; onEdit: () => void;
}) {
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={label + '. ' + answer}
      accessibilityState={{ disabled }} disabled={disabled} onPress={onEdit}
      className="min-h-12 flex-row items-center gap-2 border-t border-border py-2">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="caption">{label}</Text>
        <Text className="font-semibold">{answer}</Text>
      </View>
      <Icon icon={ChevronRight} tone="muted" />
    </AnimatedPressable>
  );
}
