import { ArrowRight, ChevronRight, Lock, Map } from 'lucide-react-native';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useWindowDimensions, View } from 'react-native';
import { CefrBadge } from '@/components/study/study-badges';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { layout } from '@/theme';
import type { ContinueLearning, PathDetail, PathSummary } from './curriculum-api';

function coverPath(pathId: string) {
  return `/api/v1/curriculum/paths/${encodeURIComponent(pathId)}/cover`;
}

export function CurriculumCover({ pathId, coverUrl, coverAssetId, compact, thumbnailWidth = 88 }: {
  pathId: string;
  coverUrl: string | null;
  coverAssetId?: string | null;
  compact?: boolean;
  thumbnailWidth?: number;
}) {
  const expected = coverPath(pathId);
  const frame = compact
    ? { width: thumbnailWidth, aspectRatio: 16 / 9 }
    : { width: '100%' as const, aspectRatio: 16 / 9 };
  if (coverUrl !== expected) {
    // No asset, or a path we cannot send credentials to. Keep the title column aligned.
    return (
      <View className="shrink-0 items-center justify-center rounded-md bg-secondary" style={frame}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon icon={Map} tone="muted" />
      </View>
    );
  }

  // Core keeps the same route when an editor replaces the artwork.
  const uri = `${getMobileEnv().coreApiUrl}${expected}`;
  return (
    <AuthImage uri={uri} compactFallback={compact} fallbackVariant="cover"
      className="shrink-0 overflow-hidden rounded-md" style={frame} contentFit="contain"
      cachePolicy={coverAssetId ? 'memory-disk' : 'none'}
      cacheKey={coverAssetId ? `${uri}:${coverAssetId}` : undefined} />
  );
}

export function CurriculumProgress({ completed, total }: { completed: number; total: number }) {
  const { t } = useTranslation('mobile');
  if (total <= 0) return null;
  const label = t('curriculum.progress', { completed, total });
  const percent = completed >= total ? 100 : Math.max(0, Math.min(99, Math.round(completed * 100 / total)));
  return (
    <View className="gap-1.5">
      <View className="flex-row flex-wrap items-center justify-between gap-x-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Text variant="caption" numeric>{label}</Text>
        <Text variant="caption" numeric className="font-semibold text-foreground">{percent}%</Text>
      </View>
      <ProgressBar className="h-1.5" value={percent} tone={completed >= total ? 'success' : 'primary'} accessibilityLabel={label} />
    </View>
  );
}

export function PathHeading({ path, variant }: { path: PathDetail | PathSummary; variant: 'detail' | 'featured' | 'row' }) {
  const { t } = useTranslation('mobile');
  const { width, fontScale } = useWindowDimensions();
  // Stack the artwork instead of suppressing it for large text or narrow screens.
  const stacked = width < layout.compactWidth || fontScale >= layout.largeTextScale;
  const total = 'requiredItems' in path ? path.requiredItems : path.totalRequiredItems;
  const detail = variant === 'detail';
  const featured = variant === 'featured';
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2">
        <View className={cn('min-w-0 flex-1 gap-2.5', !stacked && 'flex-row items-center')}>
          <CurriculumCover pathId={path.id} coverUrl={path.coverUrl} coverAssetId={path.coverAssetId}
            compact thumbnailWidth={width >= layout.formWidth ? 96 : 80} />
          <View className={cn('min-w-0 gap-1', !stacked && 'flex-1')}>
            <Text variant={detail ? 'h1' : featured ? 'h2' : 'body'} accessibilityRole={detail ? 'header' : undefined}
              className={cn(!detail && !featured && 'font-semibold')}>{path.name}</Text>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
              <CefrBadge level={path.level} />
              {path.locked ? <Text variant="caption" className="font-medium text-foreground">{t('curriculum.locked')}</Text>
                : detail && path.enrollmentStatus ? (
                  <Text variant="caption" className="font-semibold text-success" accessibilityLiveRegion="polite">
                    {t(`curriculum.enrollment.${path.enrollmentStatus}`)}
                  </Text>
                ) : !detail && !path.enrollmentStatus && total > 0 ? (
                  <Text variant="caption">{t('curriculum.requiredCount', { count: total })}</Text>
                ) : null}
              {featured ? <Text className="text-sm font-semibold text-primary">{t('curriculum.viewPath')}</Text> : null}
            </View>
          </View>
        </View>
        {!detail ? <Icon icon={path.locked ? Lock : ChevronRight} tone={path.locked ? 'muted' : 'primary'} /> : null}
      </View>
      {!detail && !path.enrollmentStatus && path.description ? (
        <Text variant="caption" numberOfLines={2}>{path.description}</Text>
      ) : null}
    </View>
  );
}

export const CatalogRow = memo(function CatalogRow({ path, first, last, resume, pending, onOpen, onContinue }: {
  path: PathSummary;
  first: boolean;
  last: boolean;
  resume?: Extract<ContinueLearning, { hasNext: true }>;
  pending: boolean;
  onOpen: (id: string) => void;
  onContinue: (target: { pathId: string; itemId: string }) => void;
}) {
  const { t } = useTranslation('mobile');
  return (
    <View className={cn('gap-3 border-x border-border bg-surface p-3.5',
      first && 'rounded-t-lg border-t', last && 'rounded-b-lg border-b', !first && 'border-t',
      resume && 'border-primary/25 bg-primary-subtle')}>
      <AnimatedPressable accessibilityRole="button" accessibilityHint={t('curriculum.viewPath')}
        className="min-h-12 justify-center" onPress={() => onOpen(path.id)}>
        <PathHeading path={path} variant={resume ? 'featured' : 'row'} />
      </AnimatedPressable>
      {path.enrollmentStatus === 'ACTIVE' ? (
        <CurriculumProgress completed={path.completedRequiredItems} total={path.requiredItems} />
      ) : null}
      {resume ? (
        <View className="gap-2">
          <Text className="text-sm text-primary-subtle-foreground">
            {t('curriculum.upNext', { title: resume.contentTitle || resume.sectionTitle || t(`curriculum.types.${resume.contentType}`) })}
          </Text>
          <Button loading={pending} onPress={() => onContinue({ pathId: path.id, itemId: resume.itemId })}
            rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" />}>{t('curriculum.continue')}</Button>
        </View>
      ) : null}
    </View>
  );
});
