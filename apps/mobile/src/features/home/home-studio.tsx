import { ArrowRight, ArrowUpRight, ChevronRight } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, useWindowDimensions, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';
import { useSafeThemeColors } from '@/components/ui/use-safe-theme';
import type { ContinueLearning } from '@/features/curriculum/curriculum-api';
import { CurriculumCover } from '@/features/curriculum/curriculum-overview';
import { getSemanticTheme, layout } from '@/theme';

// A neutral matte keeps white text readable; no text is painted over remote artwork.
const jacket = getSemanticTheme('dark');

type Suggestion = Extract<ContinueLearning, { hasNext: true }>;

function JacketCover({ next, onPath }: { next: Suggestion; onPath: () => void }) {
  const { t } = useTranslation('mobile');
  const { fontScale } = useWindowDimensions();
  const { pathId, coverUrl, coverAssetId, completedRequiredItems: done, totalRequiredItems: total } = next;
  const percent = total > 0 ? (done >= total ? 100 : Math.max(0, Math.min(99, Math.round(done * 100 / total)))) : null;
  const label = percent == null ? undefined : t('curriculum.progress', { completed: done, total });
  const stacked = fontScale >= layout.largeTextScale;
  // An unversioned or unrelated URL is not evidence of this path's cover.
  const cover = Boolean(coverAssetId?.trim()) && coverUrl === `/api/v1/curriculum/paths/${encodeURIComponent(pathId)}/cover`;
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={t('home.viewPath')} onPress={onPath}
      accessibilityHint={[next.pathName, label].filter(Boolean).join(', ')} className="min-h-12 gap-2 px-4 pb-3 pt-4"
      style={{ backgroundColor: jacket.surface }}>
      <View className={stacked || !cover ? 'gap-3' : 'flex-row items-center gap-4'}>
        {cover ? <View className={stacked ? 'w-full' : 'min-w-0 flex-[3]'}>
          <CurriculumCover pathId={pathId} coverUrl={coverUrl} coverAssetId={coverAssetId} />
        </View> : null}
        <View className={stacked || !cover ? 'gap-1' : 'min-w-0 flex-[2] gap-1'}>
          <Text variant="eyebrow" className="uppercase tracking-wider" style={{ color: jacket.primarySubtleForeground }}>{t('home.pathLabel')}</Text>
          {percent !== null ? (
            <View className="gap-1">
              <Text variant="display" numeric style={{ color: jacket.foreground }}>{percent}%</Text>
              <View className="h-1 overflow-hidden" style={{ backgroundColor: jacket.border }}>
                <View className="h-full" style={{ backgroundColor: jacket.primary, width: `${percent}%` }} />
              </View>
              <Text variant="caption" numeric style={{ color: jacket.foreground }}>{label}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View className="flex-row items-center gap-2">
        <Text className="min-w-0 flex-1 text-xs font-medium" style={{ color: jacket.primarySubtleForeground }}>{next.pathName}</Text>
        <Icon icon={ArrowUpRight} size="inline" color={jacket.primarySubtleForeground} />
      </View>
    </AnimatedPressable>
  );
}

export function LessonJacket({ next, failed, loading, paused, onContinue, onPath }: {
  next: Suggestion;
  failed: boolean;
  loading: boolean;
  paused: boolean;
  onContinue: () => void;
  onPath: () => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className="overflow-hidden rounded-md" style={{ backgroundColor: jacket.surface }}>
      <JacketCover next={next} onPath={onPath} />
      <View className="mx-4 gap-3 border-t pb-4 pt-3" style={{ borderTopColor: jacket.border }}>
        <View className="gap-1">
          <Text variant="h1" accessibilityRole="header" style={{ color: jacket.foreground }}>{next.contentTitle || next.sectionTitle}</Text>
          <Text className="text-sm" style={{ color: jacket.primarySubtleForeground }}>
            {t(`curriculum.types.${next.contentType}`)}{next.contentTitle ? ` · ${next.sectionTitle}` : ''}
          </Text>
        </View>
        {failed ? <Text accessibilityLiveRegion="polite" variant="caption" style={{ color: jacket.destructiveSubtleForeground }}>
          {t('curriculum.launchFailed')}
        </Text> : null}
        <JacketAction loading={loading} disabled={paused} onPress={onContinue}>{t('home.continueTitle')}</JacketAction>
      </View>
    </View>
  );
}

function JacketAction({ children, loading, disabled, link, onPress }: {
  children: string; loading?: boolean; disabled?: boolean; link?: boolean; onPress: () => void;
}) {
  return (
    <Button accessibilityRole={link ? 'link' : 'button'} accessibilityLabel={children}
      className="justify-between rounded-sm" labelClassName="text-base"
      loading={loading} disabled={disabled} onPress={onPress}
      rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" />}>{children}</Button>
  );
}

export function StarterJacket({ title, review, onExplore, onReview }: {
  title: string;
  review: boolean;
  onExplore: () => void;
  onReview: () => void;
}) {
  const { t } = useTranslation('mobile');
  const { fontScale, width } = useWindowDimensions();
  const stack = fontScale >= layout.largeTextScale || width < layout.compactWidth;
  return (
    <View className="gap-3 rounded-md bg-primary-subtle p-4">
      <View className={stack ? 'gap-3' : 'flex-row items-center gap-3'}>
        <Mascot mood={review ? 'coffee-study' : 'explorer'} size="lg" />
        <View className={stack ? 'gap-1' : 'min-w-0 flex-1 gap-1'}>
          <Text variant="h1" accessibilityRole="header">{title}</Text>
          {review ? <Text className="text-sm text-primary-subtle-foreground">{t('home.reviewHint')}</Text> : null}
        </View>
      </View>
      <JacketAction link={!review} onPress={review ? onReview : onExplore}>
        {t(review ? 'vocabularyHub.dueReminderCta' : 'home.explorePaths')}
      </JacketAction>
      {review ? <AnimatedPressable accessibilityRole="link" className="min-h-12 flex-row items-center justify-between" onPress={onExplore}>
        <Text className="flex-1 text-sm font-semibold">{t('home.explorePaths')}</Text>
        <Icon icon={ChevronRight} size="inline" />
      </AnimatedPressable> : null}
    </View>
  );
}

export function PracticeAction({ children, icon, onPress, busy }: {
  children: string; icon: ReactNode; onPress: () => void; busy?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const colors = useSafeThemeColors();
  return (
    <AnimatedPressable accessibilityRole="button" accessibilityLabel={children} accessibilityState={{ disabled: busy, busy }}
      disabled={busy} onPress={onPress}
      className={fontScale >= layout.largeTextScale ? 'min-h-12 w-full flex-row items-center gap-2' : 'min-h-12 min-w-0 flex-1 items-center gap-1.5'}>
      {busy ? <ActivityIndicator color={colors.primary} /> : icon}
      <Text variant="caption" className="shrink text-center font-medium text-foreground">{children}</Text>
    </AnimatedPressable>
  );
}
