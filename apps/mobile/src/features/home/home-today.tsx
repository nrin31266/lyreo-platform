import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Clock3, Flame, Gem } from 'lucide-react-native';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View, useWindowDimensions } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import type { RewardSummary } from '@/features/progress/gamification-api';
import { levelProgress } from '@/features/progress/level-progress';
import { useTodayStudyMinutes } from '@/features/study-time/use-today-study-minutes';
import { APP_ROUTES } from '@/navigation/routes';

// This is the device's local day. A profile goal or a server streak is never elapsed time.
export function TodayMinutes({ goal }: { goal?: number | null }) {
  const minutes = useTodayStudyMinutes();
  const { width, height } = useWindowDimensions();
  // Allow the study-tool handle to occupy the trailing gutter on tall phones.
  const reserveEdge = height >= 860 && width < 640;
  const { t, i18n } = useTranslation('mobile');
  const format = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const duration = minutes == null ? t('home.notRecorded')
    : minutes === 0 ? t('home.underMinute') : t('home.timeSpent', { minutes: format.format(minutes) });
  return (
    <View className={reserveEdge ? 'gap-1 pr-14' : 'gap-1'}>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3">
        <Text variant="h3" accessibilityRole="header">{t('home.today')}</Text>
        <View className="min-w-0 shrink flex-row items-center gap-1.5">
          <Icon icon={Clock3} tone={minutes == null ? 'muted' : 'primary'} size="inline" />
          <Text variant={minutes == null ? 'caption' : 'h3'} className="shrink" numeric>{duration}</Text>
        </View>
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-x-3">
        <Text variant="caption">{t('home.thisDevice')}</Text>
        {goal && goal > 0 ? <Text variant="caption" numeric>{t('home.dailyGoal', { minutes: format.format(goal) })}</Text> : null}
      </View>
    </View>
  );
}

export function HomeLevel({ summary }: { summary: RewardSummary }) {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const format = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const progress = levelProgress(summary);
  const { width, height } = useWindowDimensions();
  const reserveEdge = height >= 910 && width < 640;
  const earned = progress?.kind === 'next' ? t('home.levelEarned', {
    earned: format.format(progress.earned), required: format.format(progress.required),
  }) : null;
  const next = progress?.kind === 'next' ? t('home.levelRemaining', {
    remaining: format.format(progress.remaining), nextLevel: format.format(progress.nextLevel),
  }) : progress?.kind === 'max' ? t('home.levelCap') : t('home.levelUnknown');
  const level = Number.isSafeInteger(summary.level) && summary.level > 0 ? format.format(summary.level) : '–';
  const streak = format.format(summary.currentStreak);
  const balance = format.format(summary.diamondBalance);
  const description = [t('home.metricLevel', { value: level }), earned, next, t('home.metricStreak', { value: streak }),
    t('home.metricDiamonds', { value: balance })].filter(Boolean).join(', ');
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={description} accessibilityHint={t('home.seeRewards')}
      className="min-h-12 gap-2 border-t border-border pt-3" onPress={() => router.push({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } })}>
      <View className={reserveEdge ? 'flex-row flex-wrap items-center gap-x-6 gap-y-1'
        : 'flex-row flex-wrap items-center justify-between gap-x-4 gap-y-1'}>
        <View className="flex-row items-center gap-1">
          <Text variant="h3">{t('home.levelLabel')}</Text>
          <Text variant="h3" numeric>{level}</Text>
          <Icon icon={ChevronRight} size="inline" tone="muted" />
        </View>
        <View className="min-w-0 shrink flex-row flex-wrap items-center gap-x-4 gap-y-1">
          <View className="flex-row items-center gap-1">
            <Icon icon={Flame} size="inline" tone={summary.currentStreak > 0 ? 'warning' : 'muted'} />
            <Text className="text-sm font-medium" numeric>{t('home.streak', { count: summary.currentStreak })}</Text>
          </View>
          <View className="flex-row items-center gap-1">
            <Icon icon={Gem} size="inline" tone="accent" />
            <Text className="text-sm font-medium" numeric>{balance}</Text>
          </View>
        </View>
      </View>
      {progress ? <ProgressBar value={progress.percent} accessibilityLabel={t('rewards.xpProgress')} className="h-1.5" /> : null}
      <View className={reserveEdge ? 'flex-row flex-wrap items-center gap-x-6'
        : 'flex-row flex-wrap items-center justify-between gap-x-3'}>
        <Text variant="caption" className="font-medium text-foreground" numeric>{next}</Text>
        {earned ? <Text variant="caption" numeric>{earned}</Text> : null}
      </View>
    </AnimatedPressable>
  );
}

// Keep the rolling week available on demand, not as a proxy for today's activity.
export function WeekDisclosure({ children, expanded, onToggle }: {
  children: ReactNode; expanded: boolean; onToggle: () => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className="gap-1">
      <AnimatedPressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={t('home.weekTitle')}
        className="min-h-12 flex-row items-center justify-between gap-2" onPress={onToggle}>
        <Text className="shrink text-sm font-medium text-muted-foreground">{t('home.weekTitle')}</Text>
        <Icon icon={expanded ? ChevronUp : ChevronDown} size="inline" tone="muted" />
      </AnimatedPressable>
      {expanded ? children : null}
    </View>
  );
}
