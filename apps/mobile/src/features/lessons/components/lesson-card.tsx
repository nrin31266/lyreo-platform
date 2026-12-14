import { Image } from 'expo-image';
import { CheckCircle2, ChevronRight, Headphones, Play } from 'lucide-react-native';
import { memo, type ReactNode, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AccessBadge, CefrBadge } from '@/components/study/study-badges';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { formatTimeMs } from '@/media/types';
import { activityModeIcon } from './lesson-mode-picker-sheet';
import type { LessonActivityQuickItem, LessonCatalogItem } from '../types';

export function playableModesForLesson(lesson: LessonCatalogItem): LessonActivityQuickItem[] {
  return (lesson.activityItems ?? []).filter(
    (item) =>
      item.activityType === 'WATCH'
      || item.activityType === 'DICTATION'
      || item.activityType === 'SHADOWING',
  );
}

export const LessonThumbnail = memo(function LessonThumbnail({ lesson }: { lesson: LessonCatalogItem }) {
  const { t } = useTranslation('mobile');
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const isYoutube = lesson.sourceType === 'YOUTUBE';
  const durationLabel = lesson.durationMs != null ? formatTimeMs(lesson.durationMs) : null;

  if (lesson.imageUrl && failedUri !== lesson.imageUrl) {
    return (
      <View className="relative h-[86px] w-[118px] shrink-0 overflow-hidden rounded-xl border border-border/50 bg-muted">
        <Image
          source={{ uri: lesson.imageUrl }}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={150}
          recyclingKey={lesson.id}
          onError={() => setFailedUri(lesson.imageUrl ?? null)}
          style={{ width: '100%', height: '100%' }}
        />
        {isYoutube ? (
          <View className="absolute left-1.5 top-1.5 flex-row items-center gap-1 rounded-full bg-destructive px-2 py-0.5">
            <Icon icon={Play} size={10} tone="primaryForeground" accessible={false} />
            <Text numberOfLines={1} className="text-[10px] font-bold text-destructive-foreground">
              {t('lessons.sources.YOUTUBE')}
            </Text>
          </View>
        ) : null}
        {durationLabel ? (
          <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
            <Text numeric className="text-[10px] font-semibold text-foreground">
              {durationLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  if (isYoutube) {
    return (
      <View className="relative h-[86px] w-[118px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-destructive/20 bg-destructive/10">
        <View className="h-10 w-10 items-center justify-center rounded-full bg-destructive">
          <Icon icon={Play} size={18} tone="primaryForeground" accessible={false} />
        </View>
        <View className="absolute left-1.5 top-1.5 rounded-full bg-destructive px-2 py-0.5">
          <Text numberOfLines={1} className="text-[10px] font-bold text-destructive-foreground">
            {t('lessons.sources.YOUTUBE')}
          </Text>
        </View>
        {durationLabel ? (
          <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
            <Text numeric className="text-[10px] font-semibold text-foreground">
              {durationLabel}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  // Unified editorial Audio cover for AUDIO and TEXT lessons without artwork
  return (
    <View className="relative h-[86px] w-[118px] shrink-0 items-center justify-center overflow-hidden rounded-xl border border-primary/15 bg-primary-subtle/75">
      <View className="h-11 w-11 items-center justify-center rounded-full bg-surface">
        <Icon icon={Headphones} size={20} tone="primary" accessible={false} />
      </View>
      {durationLabel ? (
        <View className="absolute bottom-1.5 right-1.5 rounded-md bg-surface/95 px-1.5 py-0.5">
          <Text numeric className="text-[10px] font-semibold text-foreground">
            {durationLabel}
          </Text>
        </View>
      ) : null}
    </View>
  );
});

export const LessonCard = memo(function LessonCard({
  lesson,
  onSelectLesson,
  subtitle,
  statusBadge,
  originBadge,
  footer,
}: {
  lesson: LessonCatalogItem;
  onSelectLesson: (lesson: LessonCatalogItem) => void;
  subtitle?: string | null;
  statusBadge?: ReactNode;
  originBadge?: ReactNode;
  footer?: ReactNode;
}) {
  const { t } = useTranslation('mobile');
  const playableModes = useMemo(() => playableModesForLesson(lesson), [lesson]);
  const progress = lesson.progress.status === 'COMPLETED'
    ? 100
    : lesson.progress.totalPracticeActivities > 0
      ? (lesson.progress.completedActivities / lesson.progress.totalPracticeActivities) * 100
      : 0;
  const metaParts = [
    subtitle,
    lesson.channelTitle,
    lesson.sourceType !== 'YOUTUBE' && lesson.sentenceCount > 0
      ? t('lessons.sentenceCount', { count: lesson.sentenceCount })
      : null,
  ].filter(Boolean);

  return (
    <Card className="mb-3 border border-border/70" padding="md">
      <Pressable
        accessibilityRole="button"
        onPress={() => onSelectLesson(lesson)}
        className="gap-3 active:opacity-80"
      >
        <View className="flex-row items-start gap-3">
          <LessonThumbnail lesson={lesson} />
          <View className="min-w-0 flex-1 gap-1.5">
            <Text variant="subtitle" numberOfLines={2} className="font-bold leading-5 text-foreground">
              {lesson.title}
            </Text>

            <View className="flex-row flex-wrap items-center gap-1.5">
              {statusBadge}
              {originBadge}
              {lesson.cefr && lesson.cefr !== 'UNKNOWN' ? (
                <CefrBadge level={lesson.cefr} />
              ) : null}
              {lesson.requiredFeatureKey === 'lesson.plus-lessons' || lesson.locked ? (
                <AccessBadge
                  plan={lesson.requiredFeatureKey === 'lesson.plus-lessons' ? 'PLUS' : 'FREE'}
                  locked={lesson.locked}
                />
              ) : null}
              {!statusBadge && lesson.progress.status === 'COMPLETED' ? (
                <Badge
                  tone="success"
                  label={t('lessons.status.COMPLETED')}
                  icon={<Icon icon={CheckCircle2} size={11} tone="success" accessible={false} />}
                />
              ) : !statusBadge && lesson.progress.status === 'IN_PROGRESS' ? (
                <Badge tone="primary" label={t('lessons.status.IN_PROGRESS')} />
              ) : null}
            </View>

            {metaParts.length > 0 ? (
              <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
                {metaParts.join(' · ')}
              </Text>
            ) : null}
          </View>
        </View>

        {footer !== undefined ? (
          footer ? <View className="gap-2 border-t border-border/45 pt-2.5">{footer}</View> : null
        ) : playableModes.length > 0 || progress > 0 ? (
          <View className="gap-2 border-t border-border/45 pt-2.5">
            {progress > 0 ? (
              <ProgressBar
                value={progress}
                tone={lesson.progress.status === 'COMPLETED' ? 'success' : 'primary'}
                accessibilityLabel={t('lessons.progress')}
              />
            ) : null}

            {playableModes.length > 0 ? (
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row items-center gap-3">
                  {playableModes.map((mode) => {
                    const ModeIcon = activityModeIcon(mode.activityType);
                    const isCompleted = mode.status === 'COMPLETED';
                    const isInProgress = mode.status === 'IN_PROGRESS';
                    const statusLabel = isCompleted
                      ? '✓'
                      : mode.totalItems > 0 && mode.activityType !== 'WATCH'
                        ? `${mode.completedItems}/${mode.totalItems}`
                        : null;
                    return (
                      <View key={mode.id} className="flex-row items-center gap-1">
                        <Icon
                          icon={ModeIcon}
                          size={13}
                          tone={isCompleted ? 'success' : isInProgress ? 'primary' : 'muted'}
                          accessible={false}
                        />
                        <Text
                          variant="micro"
                          numberOfLines={1}
                          className={cn(
                            'font-medium',
                            isCompleted
                              ? 'font-semibold text-success'
                              : isInProgress
                                ? 'font-semibold text-primary'
                                : 'text-muted-foreground',
                          )}
                        >
                          {t(`lessons.tabs.${mode.activityType}`)}
                        </Text>
                        {statusLabel ? (
                          <Text
                            variant="micro"
                            numeric
                            className={cn(
                              'text-[11px] font-bold',
                              isCompleted ? 'text-success' : 'text-primary',
                            )}
                          >
                            {statusLabel}
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
                <Icon icon={ChevronRight} size={16} tone="muted" accessible={false} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Pressable>
    </Card>
  );
});

export function LessonCardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: count }, (_, idx) => (
        <Card key={idx} className="border border-border/70" padding="md">
          <View className="gap-3">
            <View className="flex-row items-start gap-3">
              <Skeleton className="h-[86px] w-[118px] shrink-0 rounded-xl" />
              <View className="min-w-0 flex-1 gap-2 pt-0.5">
                <Skeleton className="h-4 w-11/12" />
                <Skeleton className="h-4 w-3/4" />
                <View className="flex-row gap-2">
                  <Skeleton className="h-5 w-12 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </View>
                <Skeleton className="h-3 w-1/2" />
              </View>
            </View>
            <View className="flex-row items-center justify-between border-t border-border/45 pt-2.5">
              <View className="flex-row gap-3">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3.5 w-14" />
              </View>
              <Skeleton className="h-4 w-4 rounded-full" />
            </View>
          </View>
        </Card>
      ))}
    </View>
  );
}
