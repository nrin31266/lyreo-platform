import { useRouter } from 'expo-router';
import { Bell, BookOpen, Camera, ChartNoAxesCombined, Crown, LogOut, MessageSquare, Pencil, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { BackButton } from '@/components/navigation/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { ListSection } from '@/components/ui/list-section';
import { ListItem } from '@/components/ui/list-item';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { PlanBadge } from '@/features/entitlement/plan-badge';
import { ONBOARDING_GOALS, ONBOARDING_LEVELS } from '@/features/onboarding/validation';
import { APP_ROUTES } from '@/navigation/routes';
import { useAppLocale } from '@/providers/LocaleProvider';
import { useAppTheme } from '@/providers/AppThemeProvider';

export default function ProfileScreen() {
  const router = useRouter();
  const { signOut } = useSession();
  const { t } = useTranslation(['mobile', 'common']);
  const { preference, setPreference } = useAppTheme();
  const { locale, setLocale } = useAppLocale();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const email = gate?.status === 'ready' ? gate.me.email : undefined;
  const displayName = profile?.displayName?.trim()
    || (gate?.status === 'ready' ? gate.me.displayName : undefined)
    || '';
  const name = displayName || t('account.title');
  const { entitlements, isPlus } = useEntitlements();
  const goal = ONBOARDING_GOALS.find(option => option === profile?.goal);
  const level = ONBOARDING_LEVELS.find(option => option === profile?.currentLevel);
  const focus = (['LISTENING', 'SPEAKING', 'VOCABULARY', 'GRAMMAR'] as const).find(option => option === profile?.focusArea);
  const summary = profile && [
    goal && t(`onboarding.goals.${goal}`),
    level === 'UNKNOWN' ? t('onboarding.levels.UNKNOWN') : level,
    focus && t(`profile.focusOptions.${focus}`),
  ].filter(Boolean).join(' · ');

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} />
      <ScreenHeader title={t('tabs.profileTitle')} />

      <View className="flex-row items-center gap-4">
        <Pressable accessible={false} importantForAccessibility="no"
          disabled={!profile} className="p-1 active:opacity-75" onPress={() => router.push(APP_ROUTES.profileAvatar)}>
          <Avatar name={displayName || email || ''} uri={profile?.avatarUrl} preset={profile?.avatarPreset} size="lg" plus={isPlus} />
          {profile ? <View className="absolute bottom-0 left-0 rounded-full border-2 border-background bg-primary p-1">
            <Icon icon={Camera} size="inline" tone="primaryForeground" />
          </View> : null}
        </Pressable>
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="h2">{name}</Text>
          {email ? <Text variant="caption" selectable>{email}</Text> : null}
          {profile ? <Pressable accessibilityRole="button" className="min-h-12 flex-row items-center gap-1.5 self-start active:opacity-75"
            onPress={() => router.push(APP_ROUTES.profileAvatar)}>
            <Text className="text-sm font-semibold text-primary">{t('profile.changeAvatar')}</Text>
          </Pressable> : null}
        </View>
      </View>

      {profile ? <ListSection>
        <ListItem title={t('profile.edit')} subtitle={summary || undefined}
          left={<Icon icon={Pencil} tone="primary" />} showChevron onPress={() => router.push(APP_ROUTES.profileEdit)} />
        <Divider className="mx-4" />
        <ListItem title={t('tabs.progressLink')} subtitle={[
          t('onboarding.dailyMinutesUnit', { minutes: profile.dailyMinutes }),
          profile.toeicTargetScore == null ? null : t('profile.toeicCompact', { score: profile.toeicTargetScore }),
        ].filter(Boolean).join(' · ')} left={<Icon icon={ChartNoAxesCombined} tone="primary" />} showChevron
          onPress={() => router.push(APP_ROUTES.progress)} />
        <Divider className="mx-4" />
        <ListItem title={t('plan.title')} left={<Icon icon={Crown} tone="accent" />}
          right={entitlements?.tier === 'PLUS' || entitlements?.tier === 'FREE' ? <PlanBadge plan={entitlements.tier} /> : undefined}
          showChevron onPress={() => router.push(APP_ROUTES.plan)} />
      </ListSection> : null}

      <View className="gap-3">
        <Text variant="h3" accessibilityRole="header">{t('profile.quickControls')}</Text>
        <View className="gap-1">
          <Text variant="caption" className="font-medium">{t('settings.theme')}</Text>
          <SegmentedControl
            value={preference}
            onValueChange={value => void setPreference(value)}
            accessibilityLabel={t('settings.theme')}
            options={[
              { value: 'system', label: t('profile.themeSystem') },
              { value: 'light', label: t('common:theme.light') },
              { value: 'dark', label: t('common:theme.dark') },
            ]}
          />
        </View>
        <View className="gap-1">
          <Text variant="caption" className="font-medium">{t('settings.language')}</Text>
          <SegmentedControl
            value={locale}
            onValueChange={value => void setLocale(value)}
            accessibilityLabel={t('settings.language')}
            options={[
              { value: 'vi', label: t('profile.languageVi') },
              { value: 'en', label: t('profile.languageEn') },
            ]}
          />
        </View>
      </View>

      <ListSection>
        <ListItem title={t('chat.tutor')} left={<Icon icon={MessageSquare} tone="primary" />} showChevron
          onPress={() => router.push(APP_ROUTES.tutor)} />
        <Divider className="mx-4" />
        <ListItem title={t('tabs.notificationsLink')} left={<Icon icon={Bell} tone="primary" />} showChevron
          onPress={() => router.dismissTo(APP_ROUTES.tabs.notifications)} />
        <Divider className="mx-4" />
        <ListItem title={t('settings.title')} left={<Icon icon={SlidersHorizontal} tone="primary" />} showChevron
          onPress={() => router.push(APP_ROUTES.settings)} />
        <Divider className="mx-4" />
        <ListItem title={t('vocabularyStudy.attribution')} left={<Icon icon={BookOpen} tone="primary" />} showChevron
          onPress={() => router.push(APP_ROUTES.sources)} />
      </ListSection>

      <Button
        variant="ghost"
        className="self-center"
        labelClassName="text-muted-foreground"
        leftIcon={<Icon icon={LogOut} size="inline" tone="muted" />}
        onPress={() => setConfirmSignOut(true)}
      >
        {t('common:actions.signOut')}
      </Button>

      {__DEV__ ? (
        <ListSection>
          <ListItem title={t('ui.galleryTitle')} showChevron onPress={() => router.push(APP_ROUTES.dev.uiKit)} />
          <Divider />
          <ListItem title={t('home.mediaLab')} showChevron onPress={() => router.push(APP_ROUTES.dev.mediaLab)} />
        </ListSection>
      ) : null}

      <Dialog
        open={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title={t('profile.signOutTitle')}
        mascot={<Mascot mood="shy-laugh" size="md" />}
        footer={(
          <View className="flex-row gap-2">
            <Button className="flex-1" variant="outline" onPress={() => setConfirmSignOut(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              className="flex-1"
              variant="destructive"
              onPress={() => {
                setConfirmSignOut(false);
                void signOut();
              }}
            >
              {t('common:actions.signOut')}
            </Button>
          </View>
        )}
      >
        <Text>{t('profile.signOutMessage')}</Text>
      </Dialog>
    </Screen>
  );
}
