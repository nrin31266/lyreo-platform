import { weaknessMessageKey } from '@lyreo/i18n';
import { useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, ChevronUp, Clock3, Flame, Gem, Target, Trophy } from 'lucide-react-native';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { RewardSummary } from '@/features/progress/gamification-api';
import { levelProgress } from '@/features/progress/level-progress';
import { type LearnerWeakness, resolveWeaknessAction, supportsWeaknessAction } from '@/features/progress/weakness-action-router';
import { formatCompactStudySeconds } from '@/features/study-time/study-window';
import { useTodayStudyMinutes } from '@/features/study-time/use-today-study-minutes';
import { APP_ROUTES } from '@/navigation/routes';

export type HomeWeaknessItem = LearnerWeakness & {
  label?: string | null;
  labelEn?: string | null;
};

export type HomeWeekStats = {
  activeDays: number;
  studySeconds?: number;
  lessonCount: number;
  vocabularyReviewCount: number;
  grammarAnswerCount: number;
  toeicQuestionCount: number;
};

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
  const earned = progress?.kind === 'next' ? t('home.levelEarned', {
    earned: format.format(progress.earned), required: format.format(progress.required),
  }) : null;
  const next = progress?.kind === 'next' ? t('home.levelRemaining', {
    remaining: format.format(progress.remaining), nextLevel: format.format(progress.nextLevel),
  }) : progress?.kind === 'max' ? t('home.levelCap') : t('home.levelUnknown');
  const level = Number.isSafeInteger(summary.level) && summary.level > 0 ? format.format(summary.level) : '–';
  const streak = Number.isSafeInteger(summary.currentStreak) && summary.currentStreak >= 0 ? summary.currentStreak : 0;
  const diamonds = Number.isSafeInteger(summary.diamondBalance) && summary.diamondBalance >= 0 ? summary.diamondBalance : 0;
  const description = [t('home.metricLevel', { value: level }), earned, next].filter(Boolean).join(', ');
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={description}
      accessibilityHint={t('home.seeRewards')}
      className="min-h-12 gap-2.5 rounded-2xl border border-border/70 bg-surface p-3.5"
      onPress={() => router.push({ pathname: APP_ROUTES.progress, params: { view: 'rewards' } })}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle">
            <Icon icon={Trophy} size={16} tone="accent" accessible={false} />
          </View>
          <View className="flex-row items-baseline gap-1.5">
            <Text variant="h3">{t('home.levelLabel')}</Text>
            <Text variant="h3" className="text-primary" numeric>{level}</Text>
          </View>
        </View>
        <View className="shrink-0 flex-row items-center gap-1.5">
          <View className="flex-row items-center gap-1 rounded-full bg-muted px-2 py-0.5">
            <Icon icon={Flame} size={13} tone={streak > 0 ? 'warning' : 'muted'} accessible={false} />
            <Text variant="caption" className="font-semibold text-foreground" numeric>{format.format(streak)}</Text>
          </View>
          <View className="flex-row items-center gap-1 rounded-full bg-primary-subtle px-2 py-0.5">
            <Icon icon={Gem} size={13} tone="primary" accessible={false} />
            <Text variant="caption" className="font-semibold text-primary-subtle-foreground" numeric>{format.format(diamonds)}</Text>
          </View>
          <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
        </View>
      </View>
      {progress ? <ProgressBar value={progress.percent} accessibilityLabel={t('rewards.xpProgress')} className="h-1.5" /> : null}
      <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
        <Text variant="caption" className="font-medium text-foreground" numeric>{next}</Text>
        {earned ? <Text variant="caption" numeric>{earned}</Text> : null}
      </View>
    </AnimatedPressable>
  );
}

export function HomeWeaknessCard({
  weaknesses,
  loading,
  failed,
  onRetry,
  onOpenAll,
}: {
  weaknesses: HomeWeaknessItem[];
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  onOpenAll: () => void;
}) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const colors = useSafeThemeColors();
  const client = useApiClient();
  const router = useRouter();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const percent = useMemo(
    () => new Intl.NumberFormat(i18n.resolvedLanguage, { style: 'percent', maximumFractionDigits: 0 }),
    [i18n.resolvedLanguage],
  );

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  if (loading && weaknesses.length === 0) return null;

  if (failed && weaknesses.length === 0) {
    return (
      <AlertBanner
        tone="warning"
        message={t('home.progressUnavailable')}
        actionLabel={onRetry ? t('common:actions.retry') : undefined}
        onAction={onRetry}
      />
    );
  }

  if (weaknesses.length === 0) return null;

  const topWeaknesses = weaknesses.slice(0, 5);
  const language = i18n.resolvedLanguage ?? i18n.language;

  async function handleLaunch(item: HomeWeaknessItem) {
    const key = `${item.weaknessType}:${item.weaknessKey}`;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusyKey(key);
    setLaunchError(null);
    try {
      const target = await resolveWeaknessAction(client, item, controller.signal);
      if (controller.signal.aborted) return;
      if (!target) {
        setLaunchError(t('progress.practiceUnavailable'));
        return;
      }
      router.push(target);
    } catch {
      if (!controller.signal.aborted) setLaunchError(t('progress.practiceFailed'));
    } finally {
      if (!controller.signal.aborted) setBusyKey(null);
    }
  }

  return (
    <View className="gap-2 rounded-2xl border border-border/70 bg-surface p-4">
      <View className="flex-row items-center justify-between gap-2 pb-1">
        <View className="min-w-0 flex-1 flex-row items-center gap-2">
          <Icon icon={Target} tone="warning" size="inline" />
          <Text variant="h3" accessibilityRole="header" numberOfLines={1}>
            {t('common:weakness.title')}
          </Text>
        </View>
        <AnimatedPressable
          accessibilityRole="button"
          onPress={onOpenAll}
          className="min-h-8 flex-row items-center gap-0.5 px-1"
        >
          <Text variant="caption" className="font-semibold text-primary">
            {t('home.seeAll')}
          </Text>
          <Icon icon={ChevronRight} size="inline" tone="primary" />
        </AnimatedPressable>
      </View>

      {launchError ? <AlertBanner tone="warning" message={launchError} /> : null}

      <View>
        {topWeaknesses.map((item, index) => {
          const key = `${item.weaknessType}:${item.weaknessKey}`;
          const raw = (language?.startsWith('vi') ? item.label : item.labelEn || item.label)?.trim();
          const title = raw && raw !== item.weaknessKey
            ? raw
            : t(`common:${weaknessMessageKey(item.weaknessType, item.weaknessKey)}`, { part: item.weaknessKey });
          const severity = typeof item.severity === 'number' && Number.isFinite(item.severity)
            ? Math.max(0, Math.min(100, item.severity))
            : null;
          const actionable = supportsWeaknessAction(item.weaknessType);
          const tone = severity != null && severity >= 50 ? 'destructive' : 'warning';

          return (
            <AnimatedPressable
              key={key}
              disabled={!actionable || busyKey !== null}
              accessibilityRole={actionable ? 'button' : undefined}
              accessibilityLabel={actionable ? t('progress.practiceNamedSkill', { skill: title }) : title}
              onPress={() => void handleLaunch(item)}
              className={index > 0
                ? 'flex-row items-center gap-3 border-t border-border/60 py-2.5 active:opacity-80'
                : 'flex-row items-center gap-3 pb-2.5 pt-1 active:opacity-80'}
            >
              <View className="min-w-0 flex-1 gap-1.5">
                <View className="flex-row items-center justify-between gap-2">
                  <Text className="min-w-0 flex-1 font-medium" numberOfLines={1}>{title}</Text>
                  {severity != null ? (
                    <Text
                      variant="caption"
                      numeric
                      className={tone === 'destructive' ? 'font-semibold text-destructive' : 'font-semibold text-warning'}
                    >
                      {percent.format(severity / 100)}
                    </Text>
                  ) : null}
                </View>
                {severity != null ? (
                  <ProgressBar className="h-1" value={severity} tone={tone} accessibilityLabel={title} />
                ) : null}
                <Text variant="caption" numeric>
                  {t('common:weakness.samples', { count: item.sampleCount })}
                </Text>
              </View>
              {busyKey === key ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : actionable ? (
                <Icon icon={ChevronRight} size="inline" tone="muted" accessible={false} />
              ) : null}
            </AnimatedPressable>
          );
        })}
      </View>
    </View>
  );
}

export function HomeWeekSummary({
  hasHistory,
  week,
  loading,
  error,
  onRetry,
  onOpenProgress,
}: {
  hasHistory: boolean;
  week?: HomeWeekStats;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  onOpenProgress: () => void;
}) {
  const { t, i18n } = useTranslation(['mobile', 'common']);
  const number = useMemo(() => new Intl.NumberFormat(i18n.resolvedLanguage), [i18n.resolvedLanguage]);
  const { fontScale } = useWindowDimensions();

  return (
    <View className="gap-3 rounded-2xl border border-border/70 bg-surface p-4">
      <View className="flex-row items-center justify-between gap-2">
        <Text variant="h3" accessibilityRole="header">{t('home.weekTitle')}</Text>
        {hasHistory && week ? (
          <View className="flex-row items-center gap-2">
            {week.studySeconds != null ? (
              <Text variant="caption" className="font-semibold text-primary" numeric>
                {formatCompactStudySeconds(week.studySeconds)}
              </Text>
            ) : null}
            <Text variant="caption" numeric>{t('progress.activeDays', { count: week.activeDays })}</Text>
          </View>
        ) : null}
      </View>

      {loading ? (
        <Skeleton className="h-20 w-full rounded-xl" />
      ) : error ? (
        <AlertBanner
          tone="warning"
          message={t('home.weekUnavailable')}
          actionLabel={t('common:actions.retry')}
          onAction={onRetry}
        />
      ) : hasHistory && week ? (
        <View className="flex-row flex-wrap gap-2">
          {([
            ['home.weekLessons', week.lessonCount],
            ['home.weekWords', week.vocabularyReviewCount],
            ['home.weekGrammar', week.grammarAnswerCount],
            ['home.weekToeic', week.toeicQuestionCount],
          ] as const).map(([key, value]) => (
            <View
              key={key}
              className={fontScale >= 1.3
                ? 'w-full flex-row items-center justify-between rounded-xl bg-background/70 px-3 py-2'
                : 'grow basis-[46%] flex-row items-center justify-between gap-2 rounded-xl bg-background/70 px-3 py-2'}
            >
              <Text variant="caption" className="shrink">{t(key)}</Text>
              <Text className="font-semibold" numeric>{number.format(value)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="caption">{t('home.weekEmpty')}</Text>
      )}

      <Button
        variant="ghost"
        className="justify-start px-0"
        labelClassName="text-primary"
        rightIcon={<Icon icon={ChevronRight} size="inline" tone="primary" />}
        onPress={onOpenProgress}
      >
        {t('tabs.learnProgressCta')}
      </Button>
    </View>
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
