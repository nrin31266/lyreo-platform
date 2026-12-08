import { useState, type PropsWithChildren } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { StudyProgress } from '@/components/study/study-progress';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Screen, type ScreenEdge } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { APP_ROUTES } from '@/navigation/routes';
import { publicAttributionUrl, studyErrorKey } from '../study-presentation';
import { PRACTICE_MODES, type CatalogAttribution, type ModeAvailability } from '../study-types';

export function StudyFrame({
  children,
  fallbackHref = APP_ROUTES.tabs.vocabulary,
  edges = ['top', 'bottom'],
}: PropsWithChildren<{ fallbackHref?: import('expo-router').Href; edges?: ScreenEdge[] }>) {
  const { t } = useTranslation('mobile');
  return <Screen scroll={false} edges={edges} contentWidth="reading">
    <View className="min-h-10 justify-center"><BackButton label={t('lexicon.back')} fallbackHref={fallbackHref} /></View>
    {children}
  </Screen>;
}
export const coreMediaUrl = (path: string | null) => path ? `${getMobileEnv().coreApiUrl}${path}` : null;

export function VocabularyProgress({ completed, total, compact = false }: { completed: number; total: number; compact?: boolean }) {
  const { t } = useTranslation('mobile');
  return <StudyProgress current={completed} total={total} label={t('vocabularyStudy.progress', { completed, total })}
    compactLabel={compact ? t('vocabularyStudy.progressShort', { completed, total }) : undefined} />;
}
export type StudyLoadingVariant = 'list' | 'pack' | 'unit' | 'card' | 'detail';

export function StudyLoading({ variant = 'list' }: { variant?: StudyLoadingVariant }) {
  const { t } = useTranslation('mobile');

  if (variant === 'card') {
    return (
      <View className="gap-3 py-2" accessibilityLabel={t('vocabularyStudy.loading')} accessibilityRole="progressbar">
        <Skeleton className="h-2 rounded-full" />
        <Skeleton className="h-56 rounded-lg" />
        <View className="flex-row gap-2">
          <Skeleton className="h-12 flex-1 rounded-md" />
          <Skeleton className="h-12 flex-1 rounded-md" />
        </View>
      </View>
    );
  }

  if (variant === 'pack' || variant === 'unit') {
    return (
      <View className="gap-3 py-2" accessibilityLabel={t('vocabularyStudy.loading')} accessibilityRole="progressbar">
        <Skeleton className={variant === 'unit' ? 'h-40 rounded-lg' : 'h-24 rounded-lg'} />
        <View className="flex-row gap-2">
          <Skeleton className="h-12 flex-1 rounded-md" />
          <Skeleton className="h-12 flex-1 rounded-md" />
        </View>
        <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
          {[0, 1, 2].map(idx => (
            <View
              key={idx}
              className={`flex-row items-center gap-3 px-3.5 py-2.5 ${idx < 2 ? 'border-b border-border/40' : ''}`}
            >
              <Skeleton className="h-10 w-10 rounded-md" />
              <View className="flex-1 gap-1.5">
                <Skeleton className="h-4 w-1/2 rounded-sm" />
                <Skeleton className="h-3 w-4/5 rounded-sm" />
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  }

  if (variant === 'detail') {
    return (
      <View className="gap-3 py-2" accessibilityLabel={t('vocabularyStudy.loading')} accessibilityRole="progressbar">
        <Skeleton className="h-28 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
        <Skeleton className="h-24 rounded-lg" />
      </View>
    );
  }

  return (
    <View className="py-2" accessibilityLabel={t('vocabularyStudy.loading')} accessibilityRole="progressbar">
      <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
        {[0, 1, 2, 3].map(idx => (
          <View
            key={idx}
            className={`flex-row items-center gap-3 px-3.5 py-2.5 ${idx < 3 ? 'border-b border-border/40' : ''}`}
          >
            <Skeleton className="h-12 w-12 rounded-md" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-4 w-3/5 rounded-sm" />
              <Skeleton className="h-3 w-4/5 rounded-sm" />
            </View>
          </View>
        ))}
      </View>
    </View>
  );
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
      <Text className="flex-1 font-semibold">{title}</Text><Icon icon={expanded ? ChevronUp : ChevronDown} tone="muted" />
    </Pressable>
    {expanded ? <View className="gap-3 pb-2">{children}</View> : null}
  </View>;
}
export function StudyAttribution({ value }: { value: CatalogAttribution | null }) {
  const { t } = useTranslation('mobile');
  if (!value) return null;
  const source = publicAttributionUrl(value.sourceUrl), license = publicAttributionUrl(value.licenseUrl);
  const open = (url: string) => { void Linking.openURL(url).catch(() => undefined); };
  return <View className="gap-3">
    {value.attribution ? <Text selectable variant="caption">{value.attribution}</Text> : null}
    {value.changes ? <Text selectable variant="caption">{value.changes}</Text> : null}
    <View className="flex-row flex-wrap gap-2">
      {source ? <Button variant="outline" size="sm" onPress={() => open(source)}>{t('vocabularyStudy.source')}</Button> : null}
      {license ? <Button variant="outline" size="sm" onPress={() => open(license)}>{t('vocabularyStudy.license')}</Button> : null}
    </View>
    {value.licenseText ? <Text selectable variant="caption">{value.licenseText}</Text> : null}
  </View>;
}
export function PracticeAvailability({ availability, onSelectMode }: { availability: ModeAvailability; onSelectMode?: (mode: import('../study-types').PracticeMode) => void }) {
  const { t } = useTranslation('mobile');
  return <StudyDisclosure title={t('vocabularyStudy.practice')}>
    {PRACTICE_MODES.map(mode => {
      const count = availability[mode] ?? 0;
      const playable = count > 0 && Boolean(onSelectMode);
      return <View key={mode} className="flex-row flex-wrap items-center justify-between gap-2 border-b border-border py-2">
        <View className="min-w-0 flex-1 gap-1"><Text className="font-medium">{t(`vocabularyStudy.modes.${mode}`)}</Text>
          <Text variant="caption">{t('vocabularyStudy.questionCount', { count })}{' · '}{t(count <= 0 ? 'vocabularyStudy.noEligibleQuestions' : 'guessWord.ready')}</Text>
        </View>
        {playable ? <Button variant="outline" className="min-h-12" onPress={() => onSelectMode?.(mode)}>{t('vocabularyPractice.start')}</Button> : null}
      </View>;
    })}
  </StudyDisclosure>;
}
