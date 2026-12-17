import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Play,
  Trash2,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import {
  buildLearnTabRoute,
  buildLessonActivityRoute,
  buildPersonalCreateRoute,
} from '@/navigation/routes';
import { getLessonDetail } from './api';
import { LessonModePickerSheet, type ModePickerModeItem } from './components/lesson-mode-picker-sheet';
import { SpinningLoader } from './components/live-status-indicators';
import { requestLearnTab } from './learn-tab-intent';
import {
  buildPersonalStages,
  cancelPersonalLesson,
  formatClockMs,
  isPersonalPending,
  personalEntryToCatalogSummary,
  removePersonalLesson,
  type PersonalLibrary,
} from './personal-api';
import { usePersonalLessonProgress } from './use-personal-lesson-progress';

function ElapsedClock({ startedAt, active }: { startedAt?: string | null; active: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  if (!startedAt) return null;
  const start = Date.parse(startedAt);
  if (!Number.isFinite(start)) return null;
  const elapsedMs = Math.max(0, now - start);
  return (
    <Text variant="caption" numeric className="text-muted-foreground">
      {formatClockMs(elapsedMs)}
    </Text>
  );
}

function ProgressSkeleton() {
  return (
    <View className="gap-5">
      <View className="flex-row items-center gap-3 border-b border-border/50 pb-4">
        <Skeleton className="h-[58px] w-[88px] rounded-lg" />
        <View className="min-w-0 flex-1 gap-2">
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-3.5 w-1/2" />
        </View>
      </View>
      <View className="gap-3">
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-8 w-full" />
      </View>
    </View>
  );
}

export function PersonalProgressScreen() {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { lessonId: rawLessonId } = useLocalSearchParams<{ lessonId?: string | string[] }>();
  const lessonId = Array.isArray(rawLessonId) ? rawLessonId[0] ?? '' : rawLessonId ?? '';
  const { entry, isLoading, isError, refetch } = usePersonalLessonProgress(lessonId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const celebratedRef = useRef(false);

  const navigateBackToMine = () => {
    requestLearnTab('mine');
    if (typeof (router as { canGoBack?: () => boolean }).canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace(buildLearnTabRoute('mine'));
    }
  };

  const detailQuery = useMutation({
    mutationFn: () => getLessonDetail(client, lessonId),
    onSuccess: (detail) => {
      queryClient.setQueryData(queryKeys.lessons.detail(lessonId), detail);
      setPickerOpen(true);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => cancelPersonalLesson(client, lessonId),
    onSuccess: () => {
      queryClient.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), (existing) => {
        if (!existing) return existing;
        return {
          ...existing,
          remaining: Math.min(existing.dailyLimit, existing.remaining + 1),
          items: existing.items.filter((item) => item.id !== lessonId),
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() });
      navigateBackToMine();
    },
  });

  const removeMutation = useMutation({
    mutationFn: () => removePersonalLesson(client, lessonId),
    onSuccess: () => {
      queryClient.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), (existing) => {
        if (!existing) return existing;
        return {
          ...existing,
          items: existing.items.filter((item) => item.id !== lessonId),
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
      navigateBackToMine();
    },
  });

  const confirmRemoveFailed = () => {
    Alert.alert(
      t('personal.removeFailedTitle'),
      t('personal.removeFailedBody'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('personal.removeConfirm'),
          style: 'destructive',
          onPress: () => removeMutation.mutate(),
        },
      ],
    );
  };

  useEffect(() => {
    if (entry?.state === 'READY' && !celebratedRef.current) {
      celebratedRef.current = true;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      void queryClient.prefetchQuery({
        queryKey: queryKeys.lessons.detail(lessonId),
        queryFn: ({ signal }) => getLessonDetail(client, lessonId, signal),
      });
    }
  }, [client, entry?.state, lessonId, queryClient]);

  const stageModel = useMemo(
    () => (entry ? buildPersonalStages(entry) : null),
    [entry],
  );
  const pending = entry ? isPersonalPending(entry) : false;
  const cachedDetail = queryClient.getQueryData<Awaited<ReturnType<typeof getLessonDetail>>>(
    queryKeys.lessons.detail(lessonId),
  );
  const thumbUrl = entry?.imageUrl
    ?? (entry?.videoId ? `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg` : null);

  const pickerModes: ModePickerModeItem[] = cachedDetail
    ? cachedDetail.activities.map((item) => ({
        id: item.id,
        activityType: item.activityType,
        status: item.status,
        completedItems: item.completedItems,
        totalItems: item.totalItems,
        enabled: item.enabled,
      }))
    : (entry?.activityItems ?? []).map((item) => ({
        id: item.id,
        activityType: item.activityType,
        status: item.status,
        completedItems: item.completedItems,
        totalItems: item.totalItems,
      }));

  const handleOpenLearning = () => {
    if (cachedDetail || (entry?.activityItems && entry.activityItems.length > 0)) {
      setPickerOpen(true);
      return;
    }
    detailQuery.mutate();
  };

  return (
    <Screen scroll={false} edges={['top']}>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-4 pb-6"
      >
        <BackButton
          label={t('personal.backToMine')}
          fallbackHref={buildLearnTabRoute('mine')}
          onPress={navigateBackToMine}
        />

        <Text variant="h1" accessibilityRole="header">
          {t(
            entry?.state === 'READY'
              ? 'personal.readyTitle'
              : entry?.state === 'FAILED'
                ? 'personal.FAILED'
                : 'personal.progressTitle',
          )}
        </Text>

        {isLoading && !entry ? <ProgressSkeleton /> : null}

        {isError && !entry ? (
          <ErrorState message={t('personal.retry')} onRetry={() => void refetch()} />
        ) : null}

        {entry && stageModel ? (
          <>
            <View className="flex-row items-start gap-3 border-b border-border/50 pb-4">
              {thumbUrl ? (
                <Image
                  source={{ uri: thumbUrl }}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  style={{ width: 92, height: 60, borderRadius: 10 }}
                />
              ) : (
                <View className="h-[60px] w-[92px] items-center justify-center rounded-lg bg-destructive/10">
                  <Icon icon={Play} size={18} tone="destructive" accessible={false} />
                </View>
              )}
              <View className="min-w-0 flex-1 gap-1">
                <Text variant="subtitle" numberOfLines={2} className="font-bold leading-5 text-foreground">
                  {entry.title}
                </Text>
                <View className="flex-row items-center gap-1.5">
                  <Icon icon={Clock} size={13} tone="muted" accessible={false} />
                  <Text variant="caption" numeric numberOfLines={1} className="min-w-0 flex-1 text-muted-foreground">
                    {`${formatClockMs(entry.startMs)} – ${formatClockMs(entry.endMs)}`}
                    {entry.channelTitle ? ` · ${entry.channelTitle}` : ''}
                  </Text>
                </View>
              </View>
            </View>

            <View className="gap-2">
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1 flex-row items-center gap-2">
                  {!pending ? (
                    <Icon
                      icon={entry.state === 'FAILED' ? AlertCircle : CheckCircle2}
                      size={16}
                      tone={entry.state === 'FAILED' ? 'destructive' : 'success'}
                      accessible={false}
                    />
                  ) : null}
                  <Text variant="subtitle" numberOfLines={1} className="min-w-0 flex-1 font-semibold text-foreground">
                    {entry.state === 'READY' ? t('personal.stages.FINALIZE') : t(stageModel.currentStepKey)}
                  </Text>
                </View>
                <View className="flex-row items-center gap-2">
                  <ElapsedClock startedAt={entry.startedAt} active={pending} />
                  <Text
                    variant="caption"
                    numeric
                    className={entry.state === 'READY' ? 'font-bold text-success' : entry.state === 'FAILED' ? 'font-bold text-destructive' : 'font-bold text-primary'}
                  >
                    {`${stageModel.overallPercent}%`}
                  </Text>
                </View>
              </View>
              <ProgressBar
                value={stageModel.overallPercent}
                tone={entry.state === 'READY' ? 'success' : entry.state === 'FAILED' ? 'destructive' : 'primary'}
                accessibilityLabel={t(stageModel.currentStepKey)}
              />
            </View>

            <View className="pt-1">
              {stageModel.stages.map((stage, index) => {
                const isLast = index === stageModel.stages.length - 1;
                const showDetail = stage.state === 'running' || stage.state === 'error';
                return (
                  <View key={stage.code} className="flex-row gap-3">
                    <View className="w-5 items-center">
                      <View className="h-6 items-center justify-center">
                        {stage.state === 'running' ? (
                          <SpinningLoader size={17} tone="primary" />
                        ) : stage.state === 'done' ? (
                          <Icon icon={CheckCircle2} size={17} tone="success" accessible={false} />
                        ) : stage.state === 'error' ? (
                          <Icon icon={AlertCircle} size={17} tone="destructive" accessible={false} />
                        ) : (
                          <View className="h-2.5 w-2.5 rounded-full border border-muted-foreground/50 bg-background" />
                        )}
                      </View>
                      {!isLast ? (
                        <View
                          className={cn(
                            'min-h-[18px] w-[1.5px] flex-1',
                            stage.state === 'done' ? 'bg-success/45' : 'bg-border/70',
                          )}
                        />
                      ) : null}
                    </View>

                    <View className={cn('min-w-0 flex-1', isLast ? 'pb-1' : 'pb-4')}>
                      <Text
                        className={cn(
                          'text-sm leading-6',
                          stage.state === 'running'
                            ? 'font-bold text-primary'
                            : stage.state === 'error'
                              ? 'font-semibold text-destructive'
                              : stage.state === 'done'
                                ? 'font-medium text-foreground'
                                : 'font-normal text-muted-foreground',
                        )}
                      >
                        {t(`personal.stages.${stage.code}`)}
                      </Text>
                      {showDetail ? (
                        <Text variant="caption" className="text-muted-foreground">
                          {t(stage.detailKey)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>

            {pending ? (
              <Text variant="caption" className="text-muted-foreground">
                {t('personal.backgroundHint')}
              </Text>
            ) : null}

            {entry.state === 'FAILED' ? (
              <AlertBanner
                tone="error"
                message={t(entry.error === 'NOT_ENGLISH' ? 'personal.english' : 'personal.FAILED')}
              />
            ) : null}

            {detailQuery.isError ? (
              <AlertBanner tone="error" message={t('personal.retry')} />
            ) : null}

            {cancelMutation.isError ? (
              <AlertBanner tone="error" message={t('personal.failed')} />
            ) : null}

            {removeMutation.isError ? (
              <AlertBanner tone="error" message={t('personal.removeError')} />
            ) : null}
          </>
        ) : null}
      </ScrollView>

      {entry ? (
        <ActionFooter>
          {pending ? (
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1"
                loading={cancelMutation.isPending}
                disabled={cancelMutation.isPending}
                onPress={() => cancelMutation.mutate()}
              >
                {t('personal.cancel')}
              </Button>
              <Button
                variant="soft"
                className="flex-1"
                onPress={navigateBackToMine}
              >
                {t('personal.backToMine')}
              </Button>
            </View>
          ) : entry.state === 'READY' ? (
            <View className="gap-2">
              <Button
                fullWidth
                loading={detailQuery.isPending}
                onPress={handleOpenLearning}
              >
                {t('personal.open')}
              </Button>
              <Button
                fullWidth
                variant="outline"
                onPress={navigateBackToMine}
              >
                {t('personal.backToMine')}
              </Button>
            </View>
          ) : (
            <View className="flex-row gap-2">
              <Button
                variant="outline"
                className="flex-1"
                leftIcon={<Icon icon={Trash2} size={15} tone="destructive" accessible={false} />}
                loading={removeMutation.isPending}
                disabled={removeMutation.isPending}
                onPress={confirmRemoveFailed}
              >
                {t('personal.remove')}
              </Button>
              <Button
                className="flex-1"
                onPress={() =>
                  router.replace(
                    buildPersonalCreateRoute(
                      entry.videoId ? `https://youtu.be/${entry.videoId}` : undefined,
                    ),
                  )}
              >
                {t('personal.chooseAnotherSegment')}
              </Button>
            </View>
          )}
        </ActionFooter>
      ) : null}

      <LessonModePickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        lesson={cachedDetail ?? (entry ? personalEntryToCatalogSummary(entry) : null)}
        modes={pickerModes}
        onSelectMode={(activityId) => {
          setPickerOpen(false);
          router.push(buildLessonActivityRoute({ lessonId, activityId }));
        }}
      />
    </Screen>
  );
}
