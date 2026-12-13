import { useRouter } from 'expo-router';
import { Bell, BookOpen, ChartNoAxesCombined, Crown, LogOut, Monitor, Moon, Pencil, SlidersHorizontal, Sun } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MessageSquare } from 'lucide-react-native';
import { useSession } from '@/auth/use-session';
import { BackButton } from '@/components/navigation/back-button';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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
  const summary = profile && [
    goal && t(`onboarding.goals.${goal}`),
    level === 'UNKNOWN' ? t('onboarding.levels.UNKNOWN') : level,
    t('onboarding.dailyMinutesUnit', { minutes: profile.dailyMinutes }),
  ].filter(Boolean).join(' · ');

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} />
      <ScreenHeader title={t('tabs.profileTitle')} />

      <Card variant="subtle" padding="lg" className="gap-3">
        <View className="flex-row items-center gap-3">
          <Avatar name={displayName || email || ''} uri={profile?.avatarUrl} preset={profile?.avatarPreset} size="lg" plus={isPlus} />
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="h2">{name}</Text>
            {email ? <Text variant="caption">{email}</Text> : null}
            {entitlements ? (
              <PlanBadge plan={isPlus ? 'PLUS' : 'FREE'} />
            ) : null}
          </View>
        </View>
        {summary ? (
          <>
            <Divider />
            <Text variant="caption" className="font-medium text-muted-foreground">{summary}</Text>
          </>
        ) : null}
        {profile?.toeicTargetScore != null ? <Text variant="caption" numeric>{t('profile.toeicGoal', { score: profile.toeicTargetScore })}</Text> : null}
        {profile ? <View className="flex-row flex-wrap gap-2">
          <Button size="sm" variant="outline" onPress={() => router.push(APP_ROUTES.profileEdit)}>{t('profile.edit')}</Button>
          <Button size="sm" variant="ghost" leftIcon={<Icon icon={Pencil} size="inline" tone="muted" />}
            onPress={() => router.push(APP_ROUTES.profileAvatar)}>{t('profile.changeAvatar')}</Button>
        </View> : null}
      </Card>

      <View className="gap-3">
        <Text variant="h3" accessibilityRole="header">{t('profile.quickControls')}</Text>
        <View className="gap-1">
          <Text variant="caption" className="font-medium">{t('settings.theme')}</Text>
          <SegmentedControl
            value={preference}
            onValueChange={value => void setPreference(value)}
            accessibilityLabel={t('settings.theme')}
            options={[
              { value: 'system', label: t('profile.themeSystem'), icon: <Icon icon={Monitor} size="inline" tone="muted" /> },
              { value: 'light', label: t('common:theme.light'), icon: <Icon icon={Sun} size="inline" tone="muted" /> },
              { value: 'dark', label: t('common:theme.dark'), icon: <Icon icon={Moon} size="inline" tone="muted" /> },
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
        <ListItem title={t('plan.title')} left={<Icon icon={Crown} tone="accent" />} showChevron
          onPress={() => router.push(APP_ROUTES.plan)} />
        <Divider className="mx-4" />
        <ListItem title={t('tabs.progressLink')} left={<Icon icon={ChartNoAxesCombined} tone="primary" />} showChevron
          onPress={() => router.push(APP_ROUTES.progress)} />
        <Divider className="mx-4" />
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
        size="sm"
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
