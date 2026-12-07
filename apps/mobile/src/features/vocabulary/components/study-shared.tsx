import { useState, type PropsWithChildren } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { APP_ROUTES } from '@/navigation/routes';
import { progressPercent, publicAttributionUrl, studyErrorKey } from '../study-presentation';
import { PRACTICE_MODES, type CatalogAttribution, type ModeAvailability } from '../study-types';

export function StudyFrame({ children, fallbackHref = APP_ROUTES.tabs.vocabulary }: PropsWithChildren<{ fallbackHref?: import('expo-router').Href }>) {
  const { t } = useTranslation('mobile');
  return <Screen scroll={false} padded={false} edges={['top']} className="px-4 pt-3">
    <View className="min-h-12 justify-center pb-1"><BackButton label={t('lexicon.back')} fallbackHref={fallbackHref} /></View>
    {children}
  </Screen>;
}
export const coreMediaUrl = (path: string | null) => path ? `${getMobileEnv().coreApiUrl}${path}` : null;

export function StudyProgress({ completed, total }: { completed: number; total: number }) {
  const { t } = useTranslation('mobile');
  const label = t('vocabularyStudy.progress', { completed, total });
  return <View className="gap-1.5"><Text variant="caption">{label}</Text><ProgressBar value={progressPercent(completed, total)} accessibilityLabel={label} /></View>;
}
export function StudyLoading() {
  const { t } = useTranslation('mobile');
  return <View className="gap-3 py-3" accessibilityLabel={t('vocabularyStudy.loading')} accessibilityRole="progressbar"><Skeleton className="h-24 rounded-xl" /><Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" /></View>;
}
export function StudyFailure({ error, onRetry, invalid = false }: { error: unknown; onRetry: () => void; invalid?: boolean }) {
  const { t } = useTranslation('mobile');
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const forbidden = error instanceof ApiError && error.status === 403;
  return invalid ? <EmptyState title={t('vocabularyStudy.errors.notFound')} message={t('vocabularyStudy.invalidLink')} />
    : <View className="gap-3"><ErrorState message={t(studyErrorKey(error))} onRetry={forbidden ? undefined : onRetry} />
      {forbidden ? <Button variant="outline" onPress={() => setUpgradeOpen(true)}>{t('vocabularyStudy.accessDetails')}</Button> : null}
      <UpgradePromptSheet open={upgradeOpen} onClose={() => setUpgradeOpen(false)} error={error instanceof ApiError ? error : null} />
    </View>;
}
export function StudyAccessBlocked({ access }: { access: ReturnType<typeof import('../use-study-access').useStudyAccess> }) {
  const { t } = useTranslation('mobile');
  const [open, setOpen] = useState(false);
  if (access.isLoading) return <StudyLoading />;
  if (access.isError) return <StudyFailure error={access.error} onRetry={() => void access.refetch()} />;
  return <View className="gap-3"><Text>{t('vocabularyStudy.errors.access')}</Text><Button variant="outline" onPress={() => setOpen(true)}>{t('vocabularyStudy.accessDetails')}</Button>
    <UpgradePromptSheet open={open} onClose={() => setOpen(false)} featureAccess={access.feature} />
  </View>;
}
export function StudyDisclosure({ title, children }: PropsWithChildren<{ title: string }>) {
  const [expanded, setExpanded] = useState(false);
  return <View className="border-t border-border py-2">
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={title} onPress={() => setExpanded(v => !v)} className="min-h-12 flex-row items-center justify-between gap-3">
      <Text className="flex-1 font-semibold">{title}</Text><Icon icon={expanded ? ChevronUp : ChevronDown} size={18} tone="muted" />
    </Pressable>
    {expanded ? <View className="gap-3 pb-2">{children}</View> : null}
  </View>;
}
export function StudyAttribution({ value }: { value: CatalogAttribution | null }) {
  const { t } = useTranslation('mobile');
  if (!value) return null;
  const source = publicAttributionUrl(value.sourceUrl), license = publicAttributionUrl(value.licenseUrl);
  const open = (url: string) => { void Linking.openURL(url).catch(() => undefined); };
  return <StudyDisclosure title={t('vocabularyStudy.attribution')}>
    {value.attribution ? <Text selectable variant="caption">{value.attribution}</Text> : null}
    {value.changes ? <Text selectable variant="caption">{value.changes}</Text> : null}
    <View className="flex-row flex-wrap gap-2">
      {source ? <Button variant="outline" size="sm" onPress={() => open(source)}>{t('vocabularyStudy.source')}</Button> : null}
      {license ? <Button variant="outline" size="sm" onPress={() => open(license)}>{t('vocabularyStudy.license')}</Button> : null}
    </View>
    {value.licenseText ? <Text selectable variant="caption">{value.licenseText}</Text> : null}
  </StudyDisclosure>;
}
export function PracticeAvailability({ availability, onGuess }: { availability: ModeAvailability; onGuess?: () => void }) {
  const { t } = useTranslation('mobile');
  return <StudyDisclosure title={t('vocabularyStudy.practice')}>
    <Text variant="caption">{t('guessWord.otherModesPending')}</Text>
    {PRACTICE_MODES.map(mode => {
      const count = availability[mode] ?? 0;
      const playable = mode === 'GUESS_WORD' && count > 0 && Boolean(onGuess);
      return <View key={mode} className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-2">
        <View className="min-w-0 flex-1 gap-1"><Text className="font-medium">{t(`vocabularyStudy.modes.${mode}`)}</Text>
          <Text variant="caption">{t('vocabularyStudy.questionCount', { count })}{' · '}{t(count <= 0 ? 'vocabularyStudy.noEligibleQuestions' : playable ? 'guessWord.ready' : 'vocabularyStudy.comingSoon')}</Text>
        </View>
        {playable ? <Button variant="outline" className="min-h-12" onPress={onGuess}>{t('guessWord.title')}</Button> : null}
      </View>;
    })}
  </StudyDisclosure>;
}
