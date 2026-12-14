import { useRouter } from 'expo-router';
import {
  Camera, ChartNoAxesCombined, Check, Crown, Globe, LogOut, MonitorSmartphone, Moon, Pencil, Scale,
  Shield, SlidersHorizontal, Sun,
} from 'lucide-react-native';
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
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { ONBOARDING_GOALS, ONBOARDING_LEVELS } from '@/features/onboarding/validation';
import { cn } from '@/lib/utils';
import { APP_ROUTES } from '@/navigation/routes';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { useAppLocale } from '@/providers/LocaleProvider';

export default function ProfileScreen() {
  const router = useRouter();
  const { signOut } = useSession();
  const { t } = useTranslation(['mobile', 'common']);
  const { preference = 'system', setPreference } = useAppTheme();
  const { locale, setLocale } = useAppLocale();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [picker, setPicker] = useState<'theme' | 'language' | null>(null);
  const gate = useOptionalLearnerGate();
  const profile = gate?.status === 'ready' ? gate.profile.profile : null;
  const email = gate?.status === 'ready' ? gate.me.email : undefined;
  const displayName = profile?.displayName?.trim()
    || (gate?.status === 'ready' ? gate.me.displayName : undefined)
    || '';
  const name = displayName || t('account.title');
  const { entitlements, isPlus } = useEntitlements();
  const activeLocale = locale === 'en' ? 'en' : 'vi';
  const themeLabels = {
    system: t('profile.themeSystem'),
    light: t('common:theme.light'),
    dark: t('common:theme.dark'),
  } as const;
  const languageLabels = {
    vi: t('profile.languageVi'),
    en: t('profile.languageEn'),
  } as const;
  const themeIcon = preference === 'dark' ? Moon : preference === 'light' ? Sun : MonitorSmartphone;
  const goal = ONBOARDING_GOALS.find((option) => option === profile?.goal);
  const level = ONBOARDING_LEVELS.find((option) => option === profile?.currentLevel);
  const focus = (['LISTENING', 'SPEAKING', 'VOCABULARY', 'GRAMMAR'] as const).find((option) => option === profile?.focusArea);
  const summary = profile && [
    goal && t(`onboarding.goals.${goal}`),
    level === 'UNKNOWN' ? t('onboarding.levels.UNKNOWN') : level,
    focus && t(`profile.focusOptions.${focus}`),
  ].filter(Boolean).join(' · ');

  return (
    <Screen contentWidth="reading">
      <BackButton label={t('settings.back')} />
      <ScreenHeader title={t('tabs.profileTitle')} />

      <View className="flex-row items-center gap-4 rounded-2xl border border-border/70 bg-surface p-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('profile.changeAvatar')}
          disabled={!profile}
          className="p-0.5 active:opacity-75"
          onPress={() => router.push(APP_ROUTES.profileAvatar)}
        >
          <Avatar name={displayName || email || ''} uri={profile?.avatarUrl} preset={profile?.avatarPreset} size="lg" plus={isPlus} />
          {profile ? (
            <View className="absolute bottom-0 left-0 rounded-full border-2 border-surface bg-primary p-1">
              <Icon icon={Camera} size="inline" tone="primaryForeground" />
            </View>
          ) : null}
        </Pressable>
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="h2" numberOfLines={1}>{name}</Text>
          {email ? <Text variant="caption" selectable numberOfLines={1}>{email}</Text> : null}
          {summary ? <Text variant="caption" className="text-muted-foreground" numberOfLines={1}>{summary}</Text> : null}
        </View>
      </View>

      <ListSection>
        {profile ? (
          <>
            <ListItem
              title={t('profile.edit')}
              subtitle={summary || undefined}
              left={<Icon icon={Pencil} tone="primary" />}
              showChevron
              onPress={() => router.push(APP_ROUTES.profileEdit)}
            />
            <Divider className="mx-4" />
            <ListItem
              title={t('tabs.progressLink')}
              subtitle={[
                t('onboarding.dailyMinutesUnit', { minutes: profile.dailyMinutes }),
                profile.toeicTargetScore == null ? null : t('profile.toeicCompact', { score: profile.toeicTargetScore }),
              ].filter(Boolean).join(' · ')}
              left={<Icon icon={ChartNoAxesCombined} tone="primary" />}
              showChevron
              onPress={() => router.push(APP_ROUTES.progress)}
            />
            <Divider className="mx-4" />
            <ListItem
              title={t('plan.title')}
              left={<Icon icon={entitlements?.tier === 'PLUS' ? Crown : Shield} tone={entitlements?.tier === 'PLUS' ? 'accent' : 'primary'} />}
              right={entitlements?.tier === 'PLUS' || entitlements?.tier === 'FREE' ? (
                <Text variant="caption" className={cn('font-semibold', entitlements.tier === 'PLUS' ? 'text-accent' : 'text-muted-foreground')}>
                  {t(entitlements.tier === 'PLUS' ? 'lessons.plus' : 'tabs.planFree')}
                </Text>
              ) : undefined}
              showChevron
              onPress={() => router.push(APP_ROUTES.plan)}
            />
            <Divider className="mx-4" />
          </>
        ) : null}
        <ListItem
          title={t('settings.theme')}
          left={<Icon icon={themeIcon} tone="primary" />}
          right={
            <Text variant="caption" className="text-muted-foreground">
              {themeLabels[preference]}
            </Text>
          }
          showChevron
          onPress={() => setPicker('theme')}
        />
        <Divider className="mx-4" />
        <ListItem
          title={t('settings.language')}
          left={<Icon icon={Globe} tone="primary" />}
          right={
            <Text variant="caption" className="text-muted-foreground">
              {languageLabels[activeLocale]}
            </Text>
          }
          showChevron
          onPress={() => setPicker('language')}
        />
        <Divider className="mx-4" />
        <ListItem
          title={t('settings.title')}
          left={<Icon icon={SlidersHorizontal} tone="primary" />}
          showChevron
          onPress={() => router.push(APP_ROUTES.settings)}
        />
        <Divider className="mx-4" />
        <ListItem
          title={t('vocabularyStudy.attribution')}
          left={<Icon icon={Scale} tone="primary" />}
          showChevron
          onPress={() => router.push(APP_ROUTES.sources)}
        />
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
          <Divider className="mx-4" />
          <ListItem title={t('home.mediaLab')} showChevron onPress={() => router.push(APP_ROUTES.dev.mediaLab)} />
        </ListSection>
      ) : null}

      <Sheet
        open={picker !== null}
        onClose={() => setPicker(null)}
        title={picker === 'theme' ? t('settings.theme') : t('settings.language')}
        closeLabel={t('common:actions.close')}
      >
        <View
          className="gap-1 pb-2"
          accessibilityRole="radiogroup"
          accessibilityLabel={picker === 'theme' ? t('settings.theme') : t('settings.language')}
        >
          {picker === 'theme' ? (
            ([
              ['system', themeLabels.system, MonitorSmartphone],
              ['light', themeLabels.light, Sun],
              ['dark', themeLabels.dark, Moon],
            ] as const).map(([value, label, OptionIcon]) => {
              const checked = preference === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={label}
                  onPress={() => {
                    setPicker(null);
                    void setPreference?.(value);
                  }}
                  className={cn(
                    'min-h-14 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-80',
                    checked && 'bg-primary-subtle/50',
                  )}
                >
                  <View className={cn('h-9 w-9 items-center justify-center rounded-full', checked ? 'bg-primary' : 'bg-muted')}>
                    <Icon icon={OptionIcon} size="inline" tone={checked ? 'primaryForeground' : 'muted'} accessible={false} />
                  </View>
                  <Text className={cn('flex-1', checked ? 'font-semibold text-primary' : 'font-medium')}>{label}</Text>
                  {checked ? <Icon icon={Check} size="inline" tone="primary" accessible={false} /> : null}
                </Pressable>
              );
            })
          ) : picker === 'language' ? (
            ([
              ['vi', languageLabels.vi, 'VI'],
              ['en', languageLabels.en, 'EN'],
            ] as const).map(([value, label, code]) => {
              const checked = activeLocale === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked }}
                  accessibilityLabel={label}
                  onPress={() => {
                    setPicker(null);
                    void setLocale(value);
                  }}
                  className={cn(
                    'min-h-14 flex-row items-center gap-3 rounded-xl px-3 py-2.5 active:opacity-80',
                    checked && 'bg-primary-subtle/50',
                  )}
                >
                  <View className={cn('h-9 w-9 items-center justify-center rounded-full', checked ? 'bg-primary' : 'bg-muted')}>
                    <Text variant="caption" className={cn('font-bold', checked ? 'text-primary-foreground' : 'text-muted-foreground')}>
                      {code}
                    </Text>
                  </View>
                  <Text className={cn('flex-1', checked ? 'font-semibold text-primary' : 'font-medium')}>{label}</Text>
                  {checked ? <Icon icon={Check} size="inline" tone="primary" accessible={false} /> : null}
                </Pressable>
              );
            })
          ) : null}
        </View>
      </Sheet>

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
