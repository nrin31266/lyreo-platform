import { Redirect } from 'expo-router';
import {
  AlertTriangle,
  ArrowRight,
  BookOpenText,
  Check,
  CheckCircle2,
  Flame,
  Headphones,
  Info,
  Mic,
  Search,
  SlidersHorizontal,
  Volume2,
  Zap,
} from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Accordion } from '@/components/ui/accordion';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Chip } from '@/components/ui/chip';
import { Dialog } from '@/components/ui/dialog';
import { Divider } from '@/components/ui/divider';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { ListItem } from '@/components/ui/list-item';
import { ListSection } from '@/components/ui/list-section';
import { MarkdownText } from '@/components/ui/markdown-text';
import { Mascot, mascotMoods } from '@/components/ui/mascot';
import { ProgressBar } from '@/components/ui/progress-bar';
import { ProgressRing } from '@/components/ui/progress-ring';
import { RadioGroup } from '@/components/ui/radio-group';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { SectionHeader } from '@/components/ui/section-header';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { StatTile } from '@/components/ui/stat-tile';
import { Switch } from '@/components/ui/switch';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { useToast } from '@/components/ui/toast';
import { NavigationPreview } from '@/dev/navigation-preview';
import { StudyPatternsPreview } from '@/dev/study-patterns-preview';
import { APP_ROUTES } from '@/navigation/routes';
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

const galleryCategories = ['study', 'navigation', 'foundation', 'controls', 'feedback', 'mascot'] as const;

export default function UiKitGallery() {
  const { t } = useTranslation(['mobile', 'common']);
  const { preference, mode, lightPreset, colors, setPreference, setLightPreset } = useAppTheme();
  const { locale, setLocale } = useAppLocale();
  const { showToast } = useToast();
  const { fontScale, width } = useWindowDimensions();
  const comparisonLayout = fontScale >= 1.5 || width < 360 ? 'gap-3' : 'flex-row gap-3';
  const [category, setCategory] = useState<(typeof galleryCategories)[number]>('study');

  const [sheetOpen, setSheetOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reminders, setReminders] = useState(true);
  const [saveForReview, setSaveForReview] = useState(false);
  const [skill, setSkill] = useState('listening');
  const [query, setQuery] = useState('');
  const [goalText, setGoalText] = useState('');
  const [errorText, setErrorText] = useState('ab');
  const [buttonLoading, setButtonLoading] = useState(false);
  const [progress, setProgress] = useState(65);
  const [selectedSkills, setSelectedSkills] = useState<string[]>(['listening']);
  const [retryCount, setRetryCount] = useState(0);
  const [sampleTab, setSampleTab] = useState<'a' | 'b'>('a');
  const skillOptions = [
    { value: 'listening', label: t('ui.chipListening') },
    { value: 'shadowing', label: t('ui.chipShadowing') },
    { value: 'dictation', label: t('ui.chipDictation') },
  ];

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
    <Screen keyboardAware contentClassName="gap-4">
      <BackButton label={t('settings.back')} fallbackHref={APP_ROUTES.profile} />
      <ScreenHeader title={t('ui.galleryTitle')} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 pr-4">
        {galleryCategories.map((item) => (
          <Chip
            key={item}
            label={t(`ui.galleryCategory.${item}`)}
            selected={category === item}
            onPress={() => setCategory(item)}
          />
        ))}
      </ScrollView>

      {category === 'study' ? <StudyPatternsPreview /> : null}
      {category === 'navigation' ? <NavigationPreview /> : null}

      {category === 'foundation' ? (
        <>
          <Card className="gap-4">
            <Text variant="title">{t('ui.controlsTitle')}</Text>

            <View className="gap-2">
              <Text variant="subtitle">{t('ui.themeModeLabel')}</Text>
              <SegmentedControl
                value={preference}
                options={themeOptions}
                onValueChange={(value) => void setPreference(value)}
                accessibilityLabel={t('ui.themeModeLabel')}
              />
            </View>

            <View className="gap-2">
              <Text variant="subtitle">{t('ui.lightSurfaceComparisonTitle')}</Text>
              <Text variant="caption">
                {t('ui.activeTokens', {
                  mode,
                  preset: lightPreset,
                  bg: colors.background,
                  surface: colors.surface,
                })}
              </Text>
              <View className={comparisonLayout}>
                {lightPresets.map((preset) => (
                  <AnimatedPressable
                    key={preset.value}
                    accessibilityRole="button"
                    accessibilityLabel={preset.label}
                    accessibilityState={{ selected: lightPreset === preset.value }}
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
                    <View className="flex-row items-start gap-1">
                      <Text className="flex-1 text-xs font-bold" style={{ color: preset.palette.foreground }}>
                        {preset.label}
                      </Text>
                      {lightPreset === preset.value ? <Icon icon={Check} size="inline" color={preset.palette.primary} /> : null}
                    </View>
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
                  </AnimatedPressable>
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

            <View className={comparisonLayout}>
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
              <Text variant="h1">{t('ui.variantTitle')}</Text>
              <Text variant="h2">{t('ui.variantSubtitle')}</Text>
              <Text variant="h3">{t('ui.variantH3')}</Text>
              <Text variant="body">{t('ui.variantDefault')}</Text>
              <Text variant="caption">{t('ui.variantCaption')}</Text>
              <Text variant="micro" numeric>{t('ui.variantMicro')} · 00:42</Text>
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
        </>
      ) : null}

      {category === 'controls' ? (
        <>
          <Card className="gap-4">
            <Text variant="title">{t('ui.buttonsTitle')}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Button
                haptic
                loading={buttonLoading}
                rightIcon={<Icon icon={ArrowRight} size="inline" tone="primaryForeground" />}
                onPress={() => setButtonLoading((prev) => !prev)}
              >
                {t('ui.buttonDefault')}
              </Button>
              <Button variant="soft">{t('ui.buttonSecondary')}</Button>
              <Button variant="secondary">{t('ui.buttonSecondary')}</Button>
              <Button variant="outline">{t('ui.buttonOutline')}</Button>
              <Button variant="ghost">{t('ui.buttonGhost')}</Button>
              <Button variant="destructive">{t('ui.buttonDestructive')}</Button>
              <Button disabled>{t('ui.buttonDisabled')}</Button>
            </View>

            <View className="flex-row flex-wrap items-center gap-2">
              <Button size="xs">{t('ui.buttonExtraSmall')}</Button>
              <Button size="sm" shape="pill">{t('ui.buttonSmall')}</Button>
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
                icon={<Icon icon={Volume2} tone="foreground" />}
              />
              <IconButton
                accessibilityLabel={t('ui.buttonGhost')}
                variant="ghost"
                size="sm"
                icon={<Icon icon={BookOpenText} tone="muted" />}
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
              leftIcon={<Icon icon={Search} tone="muted" />}
            />
            <Input
              label={t('ui.inputErrorLabel')}
              placeholder={t('ui.inputErrorPlaceholder')}
              value={errorText}
              onChangeText={setErrorText}
              error={errorText.trim().length < 3 ? t('ui.inputErrorMessage') : undefined}
            />
          </Card>

          <Card className="gap-3">
            <SectionHeader title={t('ui.selectionTitle')} />
            <ListItem
              title={t('ui.switchLabel')}
              right={<Switch value={reminders} onValueChange={setReminders} accessibilityLabel={t('ui.switchLabel')} />}
            />
            <Checkbox checked={saveForReview} onCheckedChange={setSaveForReview} label={t('ui.checkboxLabel')} />
            <Divider />
            <RadioGroup value={skill} options={skillOptions} onValueChange={setSkill} accessibilityLabel={t('ui.selectionTitle')} />
            <SearchInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('ui.searchPlaceholder')}
              clearLabel={t('ui.clearSearch')}
            />
          </Card>

          <Card className="gap-3">
            <SectionHeader title={t('ui.avatarTitle')} />
            <View className="flex-row items-center gap-3">
              <Avatar name="Minh Anh" size="xs" />
              <Avatar name="Hữu Lễ" size="sm" />
              <Avatar name="Gia Huy" preset="RED_PANDA" />
              <Avatar name="Minh Anh" size="lg" plus />
            </View>
            <Divider />
            <View className="flex-row items-center gap-3">
              <ProgressRing value={progress} size={68} tone="primary" label={t('ui.progressRingLabel')} />
              <StatTile
                className="flex-1"
                value={240}
                label={t('ui.statLabel')}
                icon={<Icon icon={Zap} size="inline" tone="accent" />}
              />
            </View>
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
            <ProgressBar value={progress} tone="primary" accessibilityLabel={t('ui.progressTitle')} />
            <ProgressBar value={Math.min(100, progress + 15)} tone="accent" />
            <ProgressBar value={88} tone="success" />
            <ProgressBar value={42} tone="warning" />
            <View className="flex-row flex-wrap gap-2">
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

          <ListSection title={t('ui.listTitle')}>
            <ListItem
              title={t('ui.listAudioTitle')}
              subtitle={t('ui.listAudioSubtitle')}
              left={<Icon icon={Headphones} tone="primary" />}
              right={<Badge label="0.85×" tone="primary" />}
            />
            <Divider className="mx-4" />
            <ListItem
              title={t('ui.listSheetTitle')}
              subtitle={t('ui.listSheetSubtitle')}
              left={<Icon icon={SlidersHorizontal} tone="primary" />}
              showChevron
              onPress={() => setSheetOpen(true)}
            />
          </ListSection>

          <Card className="gap-3">
            <UnderlineTabs
              value={sampleTab}
              onValueChange={setSampleTab}
              options={[
                { value: 'a', label: t('vocabularyHub.catalogTab') },
                { value: 'b', label: t('vocabularyHub.notebookTab'), badge: 4 },
              ]}
            />
            <Button onPress={() => setSheetOpen(true)}>{t('ui.sheetAction')}</Button>
          </Card>
        </>
      ) : null}

      {category === 'feedback' ? (
        <>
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

          <Card padding="none" className="overflow-hidden">
            <View className="gap-3 p-3.5">
              <SectionHeader title={t('ui.overlaysTitle')} />
              <AlertBanner tone="info" message={t('ui.sheetBody')} />
              <Button variant="outline" onPress={() => setDialogOpen(true)}>{t('ui.dialogAction')}</Button>
              <Accordion title={t('ui.accordionTitle')}>
                <Text>{t('ui.accordionBody')}</Text>
              </Accordion>
              <MarkdownText value={t('ui.markdownSample')} />
            </View>
            <ActionFooter fullBleed={false}>
              <Button fullWidth onPress={() => showToast({ tone: 'success', message: t('ui.toastBody') })}>
                {t('ui.toastAction')}
              </Button>
            </ActionFooter>
          </Card>
        </>
      ) : null}

      {category === 'mascot' ? (
        <View className="gap-2">
          <SectionHeader title={t('ui.mascotsTitle')} count={mascotMoods.length} />
          <View className="flex-row flex-wrap gap-y-2">
            {mascotMoods.map((mood) => (
              <View key={mood} className={fontScale >= 1.5 || width < 360 ? 'w-1/2 px-1' : 'w-1/3 px-1'}>
                <View className="items-center gap-1 rounded-md border border-border bg-surface p-2">
                  <Mascot mood={mood} size="md" />
                  <Text variant="micro" className="text-center">{mood}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={t('ui.dialogTitle')}
        mascot={<Mascot mood="coffee-study" size="lg" />}
        footer={<Button onPress={() => setDialogOpen(false)}>{t('common:actions.close')}</Button>}
      >
        <Text>{t('ui.dialogBody')}</Text>
      </Dialog>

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
