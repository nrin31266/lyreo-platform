import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, useRouter } from 'expo-router';
import { ArrowRight } from 'phosphor-react-native/src/icons/ArrowRight';
import { Bell } from 'phosphor-react-native/src/icons/Bell';
import { Diamond } from 'phosphor-react-native/src/icons/Diamond';
import { Flame } from 'phosphor-react-native/src/icons/Flame';
import { Lightning } from 'phosphor-react-native/src/icons/Lightning';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useCoreResource } from '@/api/use-core-resource';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Mascot, mascotBrandSources } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { ONBOARDING_GOALS } from '@/features/onboarding/validation';
import { LearnerProgress } from '@/features/progress/learner-progress';
import { APP_ROUTES } from '@/navigation/routes';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { lyreoBrand } from '@/theme';

type GamificationSummary = {
  currentStreak: number;
  xp: number;
  diamondBalance: number;
};

function StatusValue({ icon, value }: { icon: ReactNode; value: string }) {
  return (
    <View className="min-w-0 shrink flex-row items-center gap-0.5 rounded-full bg-foreground/8 px-1.5 py-1">
      {icon}
      <Text
        variant="micro"
        numeric
        numberOfLines={1}
        maxFontSizeMultiplier={1.35}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
        className="shrink font-semibold text-foreground"
      >
        {value}
      </Text>
    </View>
  );
}

export function HomeScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const { colors } = useAppTheme();
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const name = profile?.displayName?.trim()
    || (gate?.status === 'ready' ? gate.me.displayName?.trim() : undefined);
  const { resource: gamification } = useCoreResource<GamificationSummary>('/api/v1/gamification/summary');
  const { resource: notifications } = useCoreResource<{ unreadCount: number }>('/api/v1/notifications?size=1');
  const summary = gamification.status === 'ready' ? gamification.data : null;
  const unreadCount = notifications.status === 'ready' ? notifications.data.unreadCount : 0;
  const language = i18n.resolvedLanguage;
  const number = useMemo(() => new Intl.NumberFormat(language), [language]);
  const compactNumber = useMemo(() => new Intl.NumberFormat(language, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }), [language]);
  const goal = ONBOARDING_GOALS.find(value => value === profile?.goal && value !== 'UNDECIDED');
  const goalLabel = goal === 'TOEIC' ? goal : goal ? t(`onboarding.goals.${goal}`) : undefined;
  const level = profile?.currentLevel?.match(/^[ABC][12]$/)?.[0];
  const statusLabel = [goalLabel, level].filter(Boolean).join(' · ') || lyreoBrand.name;
  const notificationLabel = unreadCount > 0
    ? t('notifications.unreadLabel', { count: unreadCount })
    : t('notifications.title');

  return (
    <Screen edges={['top']}>
      <View className="min-h-12 flex-row items-center gap-1.5">
        <Image
          source={mascotBrandSources.head}
          style={{ width: 26, height: 26 }}
          contentFit="contain"
          accessible={false}
          importantForAccessibility="no"
        />
        <View className="min-w-0 flex-1 flex-row items-center">
          <Text
            variant="micro"
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
            className="shrink rounded-full bg-primary/12 px-1.5 py-1 font-semibold text-primary"
            accessibilityLabel={statusLabel}
          >
            {statusLabel}
          </Text>
        </View>

        {summary ? (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={[
              t('home.metricStreak', { value: number.format(summary.currentStreak) }),
              t('home.metricDiamonds', { value: number.format(summary.diamondBalance) }),
              t('home.metricXp', { value: number.format(summary.xp) }),
            ].join(', ')}
            accessibilityHint={t('tabs.learnProgressCta')}
            className="min-h-12 shrink flex-row items-center gap-1"
            onPress={() => router.push(APP_ROUTES.progress)}
          >
            <StatusValue icon={<Flame size={14} weight="fill" color={summary.currentStreak > 0 ? colors.warning : colors.mutedForeground} />}
              value={compactNumber.format(summary.currentStreak)} />
            <StatusValue icon={<Diamond size={14} weight="duotone" color={colors.accent} />}
              value={compactNumber.format(summary.diamondBalance)} />
            <StatusValue icon={<Lightning size={14} weight="fill" color={colors.primary} />}
              value={compactNumber.format(summary.xp)} />
          </AnimatedPressable>
        ) : null}

        <AnimatedPressable
          accessibilityRole="button"
          accessibilityLabel={notificationLabel}
          className="h-9 w-9 items-center justify-center rounded-full bg-foreground/8"
          hitSlop={6}
          onPress={() => router.push(APP_ROUTES.notifications)}
        >
          <Bell size={19} weight={unreadCount > 0 ? 'fill' : 'regular'} color={colors.foreground} />
          {unreadCount > 0 ? (
            <View className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full border border-surface bg-destructive" />
          ) : null}
        </AnimatedPressable>
      </View>

      <View className="mt-1 gap-0.5">
        <Text accessibilityRole="header" variant="display" numberOfLines={2}>
          {name ? t('home.greeting', { name }) : t('tabs.home')}
        </Text>
        {profile?.dailyMinutes ? (
          <Text variant="caption" numeric>
            {t('home.dailyGoal', { minutes: number.format(profile.dailyMinutes) })}
          </Text>
        ) : null}
      </View>

      <Link href={APP_ROUTES.tabs.learn} asChild>
        <AnimatedPressable
          accessibilityRole="link"
          accessibilityLabel={t('home.continueAction')}
          accessibilityHint={t('home.continueTitle')}
          haptic
          className="overflow-hidden rounded-xl border border-primary/20"
        >
          <LinearGradient
            colors={[colors.primarySubtle, colors.surface]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="h1">{t('home.continueAction')}</Text>
              <Text variant="body" className="font-medium text-primary-subtle-foreground">
                {t('home.continueTitle')}
              </Text>
              <Text variant="caption">{t('home.continueMeta')}</Text>
            </View>
            <Mascot mood="listening" />
            <View className="h-8 w-8 items-center justify-center rounded-full bg-primary/15">
              <ArrowRight size={17} weight="bold" color={colors.primary} />
            </View>
          </LinearGradient>
        </AnimatedPressable>
      </Link>

      <LearnerProgress summary />
    </Screen>
  );
}
