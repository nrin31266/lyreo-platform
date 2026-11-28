import { Redirect } from 'expo-router';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Flame,
  Headphones,
  Info,
  Mic,
  Search,
  Sparkles,
  Volume2,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ListItem } from '@/components/ui/list-item';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useAppTheme } from '@/providers/AppThemeProvider';
import { useAppLocale } from '@/providers/LocaleProvider';
import {
  contrastRatio,
  type LightSurfacePreset,
  lightSurfaceThemes,
  type ThemePreference,
} from '@/theme';

type SwatchSpec = {
  role: string;
  bg: string;
  fg: string;
};

export default function UiKitGallery() {
  const { t } = useTranslation(['mobile', 'common']);
  const { preference, mode, lightPreset, colors, setPreference, setLightPreset } = useAppTheme();
  const { locale, setLocale } = useAppLocale();

  const [sheetOpen, setSheetOpen] = useState(false);
  const [goalText, setGoalText] = useState('');
  const [errorText, setErrorText] = useState('ab');
  const [buttonLoading, setButtonLoading] = useState(false);
  const [progress, setProgress] = useState(65);
  const [selectedSkills, setSelectedSkills] = useState<string[]>(['listening']);
  const [retryCount, setRetryCount] = useState(0);

  const swatches = useMemo<SwatchSpec[]>(
    () => [
      { role: 'background', bg: colors.background, fg: colors.foreground },
      { role: 'surface', bg: colors.surface, fg: colors.foreground },
      { role: 'surfaceElevated', bg: colors.surfaceElevated, fg: colors.foreground },
      { role: 'primary', bg: colors.primary, fg: colors.primaryForeground },
      { role: 'primarySubtle', bg: colors.primarySubtle, fg: colors.primarySubtleForeground },
      { role: 'secondary', bg: colors.secondary, fg: colors.secondaryForeground },
      { role: 'muted', bg: colors.muted, fg: colors.mutedForeground },
      { role: 'accent', bg: colors.accent, fg: colors.accentForeground },
      { role: 'accentSubtle', bg: colors.accentSubtle, fg: colors.accentSubtleForeground },
      { role: 'success', bg: colors.success, fg: colors.successForeground },
      { role: 'successSubtle', bg: colors.successSubtle, fg: colors.successSubtleForeground },
      { role: 'warning', bg: colors.warning, fg: colors.warningForeground },
      { role: 'warningSubtle', bg: colors.warningSubtle, fg: colors.warningSubtleForeground },
      { role: 'destructive', bg: colors.destructive, fg: colors.destructiveForeground },
      { role: 'destructiveSubtle', bg: colors.destructiveSubtle, fg: colors.destructiveSubtleForeground },
      { role: 'info', bg: colors.info, fg: colors.infoForeground },
      { role: 'infoSubtle', bg: colors.infoSubtle, fg: colors.infoSubtleForeground },
    ],
    [colors],
  );

  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  function toggleSkill(skill: string) {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((item) => item !== skill) : [...prev, skill],
    );
  }

  const themeOptions: Array<{ value: ThemePreference; label: string }> = [
    { value: 'system', label: t('common:theme.system') },
    { value: 'light', label: t('common:theme.light') },
    { value: 'dark', label: t('common:theme.dark') },
  ];

  const lightPresets: Array<{
    value: LightSurfacePreset;
    label: string;
    palette: typeof lightSurfaceThemes.white;
  }> = [
    { value: 'white', label: t('ui.lightSurfaceWhite'), palette: lightSurfaceThemes.white },
    {
      value: 'softCanvas',
      label: t('ui.lightSurfaceSoftCanvas'),
      palette: lightSurfaceThemes.softCanvas,
    },
  ];

  return (
    <Screen>
      <View className="gap-1">
        <Text variant="eyebrow">{t('ui.primitivesTitle')}</Text>
        <Text variant="display">{t('ui.galleryTitle')}</Text>
        <Text className="text-sm text-muted-foreground">{t('ui.gallerySubtitle')}</Text>
      </View>

      <Card className="gap-4">
        <Text variant="title">{t('ui.controlsTitle')}</Text>

        <View className="gap-2">
          <Text variant="subtitle">{t('ui.themeModeLabel')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {themeOptions.map((option) => (
              <Chip
                key={option.value}
                label={option.label}
                selected={preference === option.value}
                onPress={() => {
                  void setPreference(option.value);
                }}
              />
            ))}
          </View>
        </View>

        <View className="gap-2">
          <Text variant="subtitle">{t('ui.lightSurfaceLabel')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {lightPresets.map((preset) => (
              <Chip
                key={preset.value}
                label={preset.label}
                selected={lightPreset === preset.value}
                onPress={() => {
                  void setLightPreset(preset.value);
                }}
              />
            ))}
          </View>
          <Text variant="caption">
            {t('ui.activeTokens', {
              mode,
              preset: lightPreset,
              bg: colors.background,
              surface: colors.surface,
            })}
          </Text>
        </View>

        <View className="gap-2">
          <Text variant="caption" className="font-semibold uppercase tracking-wide">
            {t('ui.lightSurfaceComparisonTitle')}
          </Text>
          <View className="flex-row gap-3">
            {lightPresets.map((preset) => (
              <Pressable
                key={preset.value}
                accessibilityRole="button"
                onPress={() => {
                  void setLightPreset(preset.value);
                }}
                className="flex-1 rounded-md border p-3"
                style={{
                  backgroundColor: preset.palette.background,
                  borderColor:
                    lightPreset === preset.value ? preset.palette.primary : preset.palette.border,
                }}
              >
                <Text
                  className="text-xs font-bold"
                  style={{ color: preset.palette.foreground }}
                >
                  {preset.label}
                </Text>
                <Text
                  className="mb-2 text-xs"
                  style={{ color: preset.palette.mutedForeground }}
                >
                  {preset.palette.background}
                </Text>
                <View
                  className="rounded-sm border p-2.5"
                  style={{
                    backgroundColor: preset.palette.surface,
                    borderColor: preset.palette.border,
                  }}
                >
                  <Text
                    className="text-xs font-semibold"
                    style={{ color: preset.palette.foreground }}
                  >
                    {t('ui.lightSurfacePreviewCard')}
                  </Text>
                  <Text
                    className="text-xs"
                    style={{ color: preset.palette.mutedForeground }}
                  >
                    {preset.palette.surface}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>

        <View className="gap-2">
          <Text variant="subtitle">{t('ui.localeLabel')}</Text>
          <View className="flex-row flex-wrap gap-2">
            <Chip
              label={t('common:language.vietnamese')}
              selected={locale === 'vi'}
              onPress={() => {
                void setLocale('vi');
              }}
            />
            <Chip
              label={t('common:language.english')}
              selected={locale === 'en'}
              onPress={() => {
                void setLocale('en');
              }}
            />
          </View>
        </View>
      </Card>

      <Card className="gap-4">
        <View className="gap-1">
          <Text variant="title">{t('ui.typographyTitle')}</Text>
          <Text variant="caption">{t('ui.typographyComparisonNote')}</Text>
        </View>

        <View className="flex-row gap-3">
          <View className="flex-1 gap-1.5 rounded-md border border-border bg-background p-3">
            <Text variant="eyebrow">{t('ui.fontSansLabel')}</Text>
            <Text font="sans" className="text-sm leading-5">
              {t('ui.typographySample')}
            </Text>
          </View>
          <View className="flex-1 gap-1.5 rounded-md border border-border bg-background p-3">
            <Text variant="eyebrow">{t('ui.fontComparisonLabel')}</Text>
            <Text font="comparison" className="text-sm leading-5">
              {t('ui.typographySample')}
            </Text>
          </View>
        </View>

        <Divider />

        <View className="gap-2">
          <Text variant="eyebrow">{t('ui.variantEyebrow')}</Text>
          <Text variant="display">{t('ui.variantDisplay')}</Text>
          <Text variant="title">{t('ui.variantTitle')}</Text>
          <Text variant="subtitle">{t('ui.variantSubtitle')}</Text>
          <Text variant="default">{t('ui.variantDefault')}</Text>
          <Text variant="caption">{t('ui.variantCaption')}</Text>
        </View>
      </Card>

      <Card className="gap-3">
        <View className="gap-1">
          <Text variant="title">{t('ui.swatchesTitle')}</Text>
          <Text variant="caption">{t('ui.swatchesSubtitle')}</Text>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {swatches.map((swatch) => {
            const ratio = contrastRatio(swatch.fg, swatch.bg).toFixed(2);
            return (
              <View
                key={swatch.role}
                className="min-w-[47%] flex-1 rounded-md border border-border p-3"
                style={{ backgroundColor: swatch.bg }}
              >
                <Text className="text-xs font-bold" style={{ color: swatch.fg }}>
                  {swatch.role}
                </Text>
                <Text className="text-xs" style={{ color: swatch.fg }}>
                  {swatch.bg} · {t('ui.contrastRatio', { ratio })}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>

      <Card className="gap-4">
        <Text variant="title">{t('ui.buttonsTitle')}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button
            haptic
            loading={buttonLoading}
            leftIcon={<Icon icon={Sparkles} size={16} tone="primaryForeground" />}
            rightIcon={<Icon icon={ArrowRight} size={16} tone="primaryForeground" />}
            onPress={() => setButtonLoading((prev) => !prev)}
          >
            {t('ui.buttonDefault')}
          </Button>
          <Button variant="secondary">{t('ui.buttonSecondary')}</Button>
          <Button variant="outline">{t('ui.buttonOutline')}</Button>
          <Button variant="ghost">{t('ui.buttonGhost')}</Button>
          <Button variant="destructive">{t('ui.buttonDestructive')}</Button>
          <Button disabled>{t('ui.buttonDisabled')}</Button>
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          <Button size="sm">{t('ui.buttonSmall')}</Button>
          <Button size="default">{t('ui.buttonMedium')}</Button>
          <Button size="lg">{t('ui.buttonLarge')}</Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => setButtonLoading((prev) => !prev)}
          >
            {t('ui.buttonToggleLoading')}
          </Button>
        </View>

        <Divider />

        <Text variant="title">{t('ui.iconButtonsTitle')}</Text>
        <View className="flex-row flex-wrap items-center gap-3">
          <IconButton
            accessibilityLabel={t('ui.buttonDefault')}
            variant="default"
            icon={<Icon icon={Mic} tone="primaryForeground" />}
          />
          <IconButton
            accessibilityLabel={t('ui.buttonSecondary')}
            variant="surface"
            icon={<Icon icon={Headphones} tone="primary" />}
          />
          <IconButton
            accessibilityLabel={t('ui.buttonOutline')}
            variant="outline"
            size="sm"
            icon={<Icon icon={Volume2} size={18} tone="foreground" />}
          />
          <IconButton
            accessibilityLabel={t('ui.buttonGhost')}
            variant="ghost"
            size="sm"
            icon={<Icon icon={BookOpen} size={18} tone="muted" />}
          />
          <Icon icon={Flame} tone="accent" />
          <Icon icon={CheckCircle2} tone="success" />
          <Icon icon={AlertTriangle} tone="warning" />
          <Icon icon={Info} tone="info" />
        </View>
      </Card>

      <View className="gap-3">
        <Text variant="title">{t('ui.cardsTitle')}</Text>
        <Card variant="default">
          <Text variant="subtitle">{t('ui.cardDefault')}</Text>
        </Card>
        <Card variant="elevated">
          <Text variant="subtitle">{t('ui.cardElevated')}</Text>
        </Card>
        <Card variant="subtle">
          <Text variant="subtitle">{t('ui.cardSubtle')}</Text>
        </Card>
      </View>

      <Card className="gap-4">
        <Text variant="title">{t('ui.inputsTitle')}</Text>
        <Input
          label={t('ui.inputDefaultLabel')}
          placeholder={t('ui.inputDefaultPlaceholder')}
          helperText={t('ui.inputHelper')}
          value={goalText}
          onChangeText={setGoalText}
          leftSlot={<Icon icon={Search} size={18} tone="muted" />}
        />
        <Input
          label={t('ui.inputErrorLabel')}
          placeholder={t('ui.inputErrorPlaceholder')}
          value={errorText}
          onChangeText={setErrorText}
          error={errorText.trim().length < 3 ? t('ui.inputErrorMessage') : undefined}
        />
      </Card>

      <Card className="gap-4">
        <Text variant="title">{t('ui.badgesTitle')}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Badge label={t('ui.badgeDefault')} tone="default" />
          <Badge label={t('ui.badgePrimary')} tone="primary" />
          <Badge label={t('ui.badgeAccent')} tone="accent" />
          <Badge label={t('ui.badgeSuccess')} tone="success" />
          <Badge label={t('ui.badgeWarning')} tone="warning" />
          <Badge label={t('ui.badgeDestructive')} tone="destructive" />
          <Badge label={t('ui.badgeInfo')} tone="info" />
          <Badge label={t('ui.badgeOutline')} tone="outline" />
        </View>

        <Divider />

        <Text variant="title">{t('ui.chipsTitle')}</Text>
        <View className="flex-row flex-wrap gap-2">
          <Chip
            label={t('ui.chipListening')}
            selected={selectedSkills.includes('listening')}
            onPress={() => toggleSkill('listening')}
          />
          <Chip
            label={t('ui.chipShadowing')}
            selected={selectedSkills.includes('shadowing')}
            onPress={() => toggleSkill('shadowing')}
          />
          <Chip
            label={t('ui.chipDictation')}
            selected={selectedSkills.includes('dictation')}
            onPress={() => toggleSkill('dictation')}
          />
          <Chip label={t('ui.chipDisabled')} disabled />
        </View>
      </Card>

      <Card className="gap-4">
        <View className="flex-row items-center justify-between">
          <Text variant="title">{t('ui.progressTitle')}</Text>
          <Text variant="subtitle">{progress}%</Text>
        </View>
        <ProgressBar value={progress} tone="primary" />
        <ProgressBar value={Math.min(100, progress + 15)} tone="accent" />
        <ProgressBar value={88} tone="success" />
        <ProgressBar value={42} tone="warning" />
        <View className="flex-row gap-2">
          <Button
            size="sm"
            variant="outline"
            onPress={() => setProgress((value) => Math.max(0, value - 10))}
          >
            {t('ui.progressDecrease')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onPress={() => setProgress((value) => Math.min(100, value + 10))}
          >
            {t('ui.progressIncrease')}
          </Button>
        </View>

        <Divider />

        <Text variant="title">{t('ui.skeletonTitle')}</Text>
        <View className="flex-row items-center gap-3">
          <Skeleton className="h-12 w-12 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="w-2/3" />
            <Skeleton className="w-1/2" />
          </View>
        </View>
      </Card>

      <Card className="gap-2">
        <Text variant="title">{t('ui.listTitle')}</Text>
        <ListItem
          title={t('ui.listAudioTitle')}
          subtitle={t('ui.listAudioSubtitle')}
          left={<Icon icon={Headphones} tone="primary" />}
          right={<Badge label="0.85×" tone="primary" />}
        />
        <Divider />
        <ListItem
          title={t('ui.listSheetTitle')}
          subtitle={t('ui.listSheetSubtitle')}
          left={<Icon icon={Sparkles} tone="accent" />}
          showChevron
          onPress={() => setSheetOpen(true)}
        />
        <Button onPress={() => setSheetOpen(true)}>{t('ui.sheetAction')}</Button>
      </Card>

      <View className="gap-3">
        <Text variant="title">{t('ui.statesTitle')}</Text>
        <EmptyState title={t('ui.emptyTitle')} message={t('ui.emptyMessage')} />
        <ErrorState
          title={t('ui.errorTitle')}
          message={t('ui.errorMessage')}
          correlationId="req-ui-kit-42"
          onRetry={() => setRetryCount((count) => count + 1)}
        />
        {retryCount > 0 ? (
          <Text variant="caption">{t('ui.retryCount', { count: retryCount })}</Text>
        ) : null}
        <LoadingState />
      </View>

      <Sheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t('ui.sheetTitle')}
        closeLabel={t('common:actions.close')}
      >
        <View className="gap-3 pb-4">
          <Text className="leading-6 text-muted-foreground">{t('ui.sheetBody')}</Text>
          <Button variant="secondary" onPress={() => setSheetOpen(false)}>
            {t('common:actions.close')}
          </Button>
        </View>
      </Sheet>
    </Screen>
  );
}
