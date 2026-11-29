import { useRouter } from 'expo-router';
import type { Icon as PhosphorIcon } from 'phosphor-react-native';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';
import { ChartLineUpIcon } from 'phosphor-react-native/src/icons/ChartLineUp';
import { DesktopIcon } from 'phosphor-react-native/src/icons/Desktop';
import { MoonIcon } from 'phosphor-react-native/src/icons/Moon';
import { SignOutIcon } from 'phosphor-react-native/src/icons/SignOut';
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import { SunIcon } from 'phosphor-react-native/src/icons/Sun';
import { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/auth/use-session';
import { Accordion } from '@/components/ui/accordion';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Divider } from '@/components/ui/divider';
import { ListItem } from '@/components/ui/list-item';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { ONBOARDING_GOALS, ONBOARDING_LEVELS } from '@/features/onboarding/validation';
import { APP_ROUTES } from '@/navigation/routes';
import { useAppLocale } from '@/providers/LocaleProvider';
import { useAppTheme } from '@/providers/AppThemeProvider';

export default function ProfileTabScreen() {
  const router = useRouter();
  const { signOut } = useSession();
  const { t } = useTranslation(['mobile', 'common']);
  const { preference, setPreference, colors } = useAppTheme();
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

  function navigationIcon(Icon: PhosphorIcon) {
    return (
      <View className="size-9 items-center justify-center rounded-full bg-primary/10" importantForAccessibility="no-hide-descendants">
        <Icon size={19} color={colors.primary} weight="duotone" />
      </View>
    );
  }

  return (
    <Screen edges={['top']} contentClassName="gap-4">
      <ScreenHeader title={t('tabs.profileTitle')} />

      <Card variant="elevated" padding="lg" className="gap-3">
        <View className="flex-row items-center gap-3">
          <Avatar name={displayName || email || ''} uri={profile?.avatarUrl} size="lg" plus={isPlus} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="h2">{name}</Text>
            {email ? <Text variant="caption">{email}</Text> : null}
          </View>
          {entitlements ? (
            <Badge label={isPlus ? t('entitlement.badges.plus') : t('tabs.planFree')} tone={isPlus ? 'accent' : 'outline'} />
          ) : null}
        </View>
        {summary ? (
          <>
            <Divider />
            <Text variant="caption" className="font-medium text-muted-foreground">{summary}</Text>
          </>
        ) : null}
      </Card>

      <Card padding="md" className="gap-2.5">
        <Text variant="h3" accessibilityRole="header">{t('profile.quickControls')}</Text>
        <View className="gap-1">
          <Text variant="caption" className="font-medium">{t('settings.theme')}</Text>
          <SegmentedControl
            value={preference}
            onValueChange={value => void setPreference(value)}
            accessibilityLabel={t('settings.theme')}
            options={[
              { value: 'system', label: t('profile.themeSystem'), icon: <DesktopIcon size={14} color={colors.mutedForeground} /> },
              { value: 'light', label: t('common:theme.light'), icon: <SunIcon size={14} color={colors.mutedForeground} /> },
              { value: 'dark', label: t('common:theme.dark'), icon: <MoonIcon size={14} color={colors.mutedForeground} /> },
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
      </Card>

      <Card padding="none">
        <ListItem title={t('tabs.progressLink')} left={navigationIcon(ChartLineUpIcon)} showChevron
          onPress={() => router.push(APP_ROUTES.progress)} />
        <Divider className="mx-3" />
        <ListItem title={t('tabs.notificationsLink')} left={navigationIcon(BellIcon)} showChevron
          onPress={() => router.push(APP_ROUTES.notifications)} />
        <Divider className="mx-3" />
        <ListItem title={t('settings.title')} left={navigationIcon(SlidersHorizontalIcon)} showChevron
          onPress={() => router.push(APP_ROUTES.settings)} />
      </Card>

      <Button
        size="sm"
        variant="ghost"
        className="self-center"
        labelClassName="text-muted-foreground"
        leftIcon={<SignOutIcon size={16} color={colors.mutedForeground} />}
        onPress={() => setConfirmSignOut(true)}
      >
        {t('common:actions.signOut')}
      </Button>

      {__DEV__ ? (
        <Accordion title={t('home.devTools')}>
          <ListItem title={t('ui.galleryTitle')} showChevron onPress={() => router.push(APP_ROUTES.dev.uiKit)} />
          <Divider />
          <ListItem title={t('home.mediaLab')} showChevron onPress={() => router.push(APP_ROUTES.dev.mediaLab)} />
        </Accordion>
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
