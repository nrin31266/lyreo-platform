import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronRight,
  Mic2,
  PenLine,
  PlayCircle,
  Trash2,
} from 'lucide-react-native';
import { memo } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { formatTimeMs } from '@/media/types';
import { SpinningLoader } from './live-status-indicators';
import type {
  LessonActivityType,
  LessonProgress,
  LessonProgressStatus,
  LessonSourceType,
} from '../types';

export type ModePickerLessonSummary = {
  id: string;
  title: string;
  sourceType: LessonSourceType;
  cefr?: string | null;
  durationMs?: number | null;
  sentenceCount?: number;
  channelTitle?: string | null;
  progress?: LessonProgress;
};

export type ModePickerModeItem = {
  id: string;
  activityType: LessonActivityType;
  status: LessonProgressStatus;
  completedItems: number;
  totalItems: number;
  enabled?: boolean;
};

export function activityModeIcon(activityType: LessonActivityType) {
  switch (activityType) {
    case 'WATCH':
      return PlayCircle;
    case 'DICTATION':
      return PenLine;
    case 'SHADOWING':
      return Mic2;
  }
}

export const LessonModePickerSheet = memo(function LessonModePickerSheet({
  open,
  onClose,
  lesson,
  modes,
  currentActivityId,
  assignmentHint,
  title,
  saved,
  saving,
  canToggleSave,
  onToggleSave,
  canRemove,
  removing,
  onRemove,
  onSelectMode,
}: {
  open: boolean;
  onClose: () => void;
  lesson: ModePickerLessonSummary | null;
  modes: readonly ModePickerModeItem[];
  currentActivityId?: string;
  assignmentHint?: string;
  title?: string;
  saved?: boolean;
  saving?: boolean;
  canToggleSave?: boolean;
  onToggleSave?: () => void;
  canRemove?: boolean;
  removing?: boolean;
  onRemove?: () => void;
  onSelectMode: (activityId: string, activityType: LessonActivityType) => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const visibleModes = modes.filter(
    (item) =>
      item.enabled !== false
      && (item.activityType === 'WATCH'
        || item.activityType === 'DICTATION'
        || item.activityType === 'SHADOWING'),
  );
  const resolvedTitle = title ?? (currentActivityId ? t('lessons.switchModeTitle') : t('lessons.chooseModeTitle'));
  const overallProgress = lesson?.progress
    ? lesson.progress.status === 'COMPLETED'
      ? 100
      : lesson.progress.totalPracticeActivities > 0
        ? Math.round((lesson.progress.completedActivities / lesson.progress.totalPracticeActivities) * 100)
        : 0
    : 0;
  const durationLabel = lesson?.durationMs != null ? formatTimeMs(lesson.durationMs) : null;
  const metaParts = [
    lesson?.channelTitle,
    durationLabel,
    lesson?.cefr && lesson.cefr !== 'UNKNOWN' ? lesson.cefr : null,
    lesson?.sentenceCount && lesson.sentenceCount > 0
      ? t('lessons.sentenceCount', { count: lesson.sentenceCount })
      : null,
    overallProgress > 0 ? `${overallProgress}%` : null,
  ].filter(Boolean);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      scrollable={Boolean(assignmentHint)}
      title={resolvedTitle}
      closeLabel={t('common:actions.close')}
      headerAction={
        canToggleSave && onToggleSave ? (
          <IconButton
            accessibilityLabel={t(saved ? 'personal.bookmarkRemove' : 'personal.bookmarkSave')}
            accessibilityState={{ selected: Boolean(saved), busy: Boolean(saving) }}
            variant={saved ? 'outline' : 'surface'}
            className={saved ? 'border-primary bg-primary-subtle' : undefined}
            disabled={Boolean(saving)}
            icon={
              saving
                ? <SpinningLoader size={18} tone={saved ? 'primary' : 'muted'} />
                : <Icon icon={saved ? BookmarkCheck : Bookmark} tone={saved ? 'primary' : 'muted'} />
            }
            onPress={onToggleSave}
          />
        ) : canRemove && onRemove ? (
          <IconButton
            accessibilityLabel={t('personal.remove')}
            accessibilityState={{ busy: Boolean(removing) }}
            variant="surface"
            disabled={Boolean(removing)}
            icon={
              removing
                ? <SpinningLoader size={18} tone="destructive" />
                : <Icon icon={Trash2} tone="destructive" />
            }
            onPress={onRemove}
          />
        ) : undefined
      }
    >
      <View className="gap-3 pb-2">
        {lesson ? (
          <View className="gap-0.5 px-1">
            <Text variant="subtitle" numberOfLines={2} className="font-semibold leading-5 text-foreground">
              {lesson.title}
            </Text>
            {metaParts.length > 0 ? (
              <Text variant="micro" numberOfLines={1} className="text-muted-foreground">
                {metaParts.join(' · ')}
              </Text>
            ) : null}
          </View>
        ) : null}

        {assignmentHint ? <Text variant="caption" className="px-1">{assignmentHint}</Text> : null}
        <View className="overflow-hidden rounded-xl border border-border/75 bg-surface">
          {visibleModes.map((item, idx) => {
            const isCurrent = Boolean(currentActivityId && item.id === currentActivityId);
            const isCompleted = item.status === 'COMPLETED';
            const ModeIcon = activityModeIcon(item.activityType);
            const showCount = item.activityType !== 'WATCH' && item.totalItems > 0;

            return (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: isCurrent }}
                onPress={() => onSelectMode(item.id, item.activityType)}
                className={cn(
                  'min-h-[56px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60',
                  idx > 0 && 'border-t border-border/45',
                  isCurrent && 'bg-primary-subtle/40',
                )}
              >
                <Icon
                  icon={ModeIcon}
                  size={20}
                  tone={isCurrent ? 'primary' : 'muted'}
                  accessible={false}
                />

                <View className="min-w-0 flex-1 gap-0.5">
                  <Text
                    numberOfLines={1}
                    className={cn('text-sm font-semibold', isCurrent ? 'text-primary' : 'text-foreground')}
                  >
                    {t(`lessons.activities.${item.activityType}`)}
                  </Text>
                  <Text variant="micro" numberOfLines={1} className="text-muted-foreground">
                    {t(`lessons.activityDescriptions.${item.activityType}`)}
                  </Text>
                </View>

                <View className="flex-row items-center gap-2">
                  {isCurrent ? (
                    <>
                      <Text variant="micro" className="font-semibold text-primary">
                        {t('lessons.currentMode')}
                      </Text>
                      <Icon icon={Check} size={17} tone="primary" accessible={false} />
                    </>
                  ) : (
                    <>
                      {showCount ? (
                        <Text variant="micro" numeric className="font-semibold text-muted-foreground">
                          {`${item.completedItems}/${item.totalItems}`}
                        </Text>
                      ) : null}
                      {isCompleted ? (
                        <Icon icon={CheckCircle2} size={17} tone="success" accessible={false} />
                      ) : (
                        <Icon icon={ChevronRight} size={17} tone="muted" accessible={false} />
                      )}
                    </>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Sheet>
  );
});
