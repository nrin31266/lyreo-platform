import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Bookmark, Clock, PlayCircle, Plus, Trash2, Video } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, ScrollView, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Text } from '@/components/ui/text';
import {
  buildLessonActivityRoute,
  buildPersonalCreateRoute,
  buildPersonalProgressRoute,
} from '@/navigation/routes';
import { getLessonDetail } from './api';
import { LessonCard, LessonCardSkeleton } from './components/lesson-card';
import { LessonModePickerSheet, type ModePickerModeItem } from './components/lesson-mode-picker-sheet';
import { SpinningLoader } from './components/live-status-indicators';
import {
  buildPersonalStages,
  formatClockMs,
  getPersonalLibrary,
  isPersonalPending,
  personalEntryToCatalogSummary,
  personalErrorKey,
  removePersonalLesson,
  savePersonalLesson,
  unsavePersonalLesson,
  upsertPersonalEntryInLibrary,
  type PersonalLessonEntry,
  type PersonalLibrary,
} from './personal-api';
import type { LessonDetail } from './types';

export function PersonalLessons({ link = '' }: { link?: string }) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [selectedEntry, setSelectedEntry] = useState<PersonalLessonEntry | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<LessonDetail | null>(null);

  const library = useQuery({
    queryKey: queryKeys.lessons.personal(link),
    staleTime: 10_000,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getPersonalLibrary(client, link, signal),
    refetchInterval: (q) => (Array.isArray(q.state.data?.items) && q.state.data.items.some(isPersonalPending) ? 2500 : false),
    retry: false,
  });

  const saveMutation = useMutation({
    mutationFn: async ({ lessonId, saved }: { lessonId: string; saved: boolean }) => {
      if (saved) {
        await unsavePersonalLesson(client, lessonId);
        return { lessonId, saved: false };
      }
      await savePersonalLesson(client, lessonId);
      return { lessonId, saved: true };
    },
    onSuccess: ({ lessonId, saved }) => {
      setSelectedEntry((current) => (current && current.id === lessonId ? { ...current, saved } : current));
      queryClient.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), (existing) => {
        if (!existing) return existing;
        if (!saved) {
          return {
            ...existing,
            items: existing.items.filter((item) => item.id !== lessonId || item.origin === 'CREATED'),
          };
        }
        const match = library.data?.items.find((item) => item.id === lessonId);
        return match ? upsertPersonalEntryInLibrary(existing, { ...match, saved: true }) : existing;
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (lessonId: string) => removePersonalLesson(client, lessonId),
    onSuccess: (_result, lessonId) => {
      setSelectedEntry((current) => {
        if (current?.id === lessonId) {
          setSelectedDetail(null);
          return null;
        }
        return current;
      });
      queryClient.setQueryData<PersonalLibrary>(queryKeys.lessons.personal(''), (existing) => {
        if (!existing) return existing;
        return {
          ...existing,
          items: existing.items.filter((item) => item.id !== lessonId),
        };
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
    },
  });

  const confirmRemove = (entry: PersonalLessonEntry) => {
    const isFailed = entry.state === 'FAILED';
    Alert.alert(
      t(isFailed ? 'personal.removeFailedTitle' : 'personal.removeReadyTitle'),
      t(isFailed ? 'personal.removeFailedBody' : 'personal.removeReadyBody'),
      [
        { text: t('common:actions.cancel'), style: 'cancel' },
        {
          text: t('personal.removeConfirm'),
          style: 'destructive',
          onPress: () => removeMutation.mutate(entry.id),
        },
      ],
    );
  };

  const detailMutation = useMutation({
    mutationFn: (entry: PersonalLessonEntry) => getLessonDetail(client, entry.id),
    onSuccess: (detail, entry) => {
      queryClient.setQueryData(queryKeys.lessons.detail(entry.id), detail);
      setSelectedEntry(entry);
      setSelectedDetail(detail);
    },
  });

  const openEntry = (entry: PersonalLessonEntry) => {
    if (entry.state !== 'READY') {
      router.push(buildPersonalProgressRoute(entry.id));
      return;
    }
    const cached = queryClient.getQueryData<LessonDetail>(queryKeys.lessons.detail(entry.id));
    if (cached) {
      setSelectedEntry(entry);
      setSelectedDetail(cached);
      return;
    }
    if (entry.activityItems && entry.activityItems.length > 0) {
      void queryClient.prefetchQuery({
        queryKey: queryKeys.lessons.detail(entry.id),
        queryFn: ({ signal }) => getLessonDetail(client, entry.id, signal),
        staleTime: 60_000,
      });
      setSelectedEntry(entry);
      setSelectedDetail(null);
      return;
    }
    detailMutation.mutate(entry);
  };

  const items = Array.isArray(library.data?.items) ? library.data.items : [];
  const pickerSummary = selectedDetail ?? (selectedEntry ? personalEntryToCatalogSummary(selectedEntry) : null);
  const pickerModes: ModePickerModeItem[] = selectedDetail
    ? selectedDetail.activities.map((item) => ({
        id: item.id,
        activityType: item.activityType,
        status: item.status,
        completedItems: item.completedItems,
        totalItems: item.totalItems,
        enabled: item.enabled,
      }))
    : (selectedEntry?.activityItems ?? []).map((item) => ({
        id: item.id,
        activityType: item.activityType,
        status: item.status,
        completedItems: item.completedItems,
        totalItems: item.totalItems,
      }));
  const canToggleSheetSave = Boolean(selectedEntry && selectedEntry.origin !== 'CREATED');

  return (
    <ScrollView
      className="flex-1 px-4"
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerClassName={link ? 'gap-3 pb-6' : 'gap-3 pb-28'}
    >
      {library.data ? (
        <View className="flex-row items-center justify-between gap-2 px-0.5 pt-0.5">
          <Text variant="caption" numeric className="min-w-0 flex-1 text-muted-foreground">
            {t('personal.quota', {
              remaining: library.data.remaining,
              dailyLimit: library.data.dailyLimit,
            })}
          </Text>
          <Badge
            tone={library.data.remaining > 0 ? 'primary' : 'warning'}
            label={`${library.data.remaining}/${library.data.dailyLimit}`}
          />
        </View>
      ) : null}

      {library.isPending && !library.data ? <LessonCardSkeleton count={2} /> : null}

      {library.isError && !library.data ? (
        <ErrorState message={t('personal.retry')} onRetry={() => void library.refetch()} />
      ) : null}

      {saveMutation.isError ? (
        <AlertBanner tone="error" message={t(personalErrorKey(saveMutation.error))} />
      ) : null}

      {removeMutation.isError ? (
        <AlertBanner tone="error" message={t('personal.removeError')} />
      ) : null}

      {detailMutation.isError ? (
        <AlertBanner tone="error" message={t('personal.retry')} />
      ) : null}

      {items.map((entry) => {
        const pending = isPersonalPending(entry);
        const failed = entry.state === 'FAILED';
        const stages = pending ? buildPersonalStages(entry) : null;
        const rangeLabel = entry.endMs > entry.startMs
          ? `${formatClockMs(entry.startMs)} – ${formatClockMs(entry.endMs)}`
          : null;
        const summary = personalEntryToCatalogSummary(entry);
        const isSavedOrigin = entry.origin === 'SAVED';

        const statusBadge = pending || failed ? (
          <Badge
            tone={failed ? 'destructive' : 'info'}
            label={t(`personal.${entry.state}` as const)}
          />
        ) : undefined;

        const originBadge = entry.state === 'READY' && entry.saved ? (
          <Badge
            tone={isSavedOrigin ? 'neutral' : 'primary'}
            label={t(isSavedOrigin ? 'personal.originSaved' : 'personal.originCreated')}
            icon={
              <Icon
                icon={isSavedOrigin ? Bookmark : Video}
                size={11}
                tone={isSavedOrigin ? 'muted' : 'primary'}
                accessible={false}
              />
            }
          />
        ) : undefined;

        const customFooter = pending && stages ? (
          <View className="gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
                <SpinningLoader size={13} tone="primary" />
                <Text variant="caption" numberOfLines={1} className="min-w-0 flex-1 font-medium text-primary">
                  {t(stages.currentStepKey)}
                </Text>
              </View>
              <Text variant="micro" numeric className="font-semibold text-primary">
                {`${stages.overallPercent}%`}
              </Text>
            </View>
            <ProgressBar value={stages.overallPercent} tone="primary" accessibilityLabel={t(stages.currentStepKey)} />
          </View>
        ) : failed ? (
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="caption" className="min-w-0 flex-1 text-destructive">
              {t(entry.error === 'NOT_ENGLISH' ? 'personal.english' : 'personal.FAILED')}
            </Text>
            <View className="flex-row items-center gap-2">
              <Text variant="micro" className="font-semibold text-primary">
                {t('personal.viewProgress')}
              </Text>
              <IconButton
                size="xs"
                variant="surface"
                accessibilityLabel={t('personal.remove')}
                disabled={removeMutation.isPending && removeMutation.variables === entry.id}
                icon={
                  removeMutation.isPending && removeMutation.variables === entry.id
                    ? <SpinningLoader size={14} tone="destructive" />
                    : <Icon icon={Trash2} size={14} tone="destructive" accessible={false} />
                }
                onPress={(event) => {
                  event?.stopPropagation?.();
                  confirmRemove(entry);
                }}
              />
            </View>
          </View>
        ) : !entry.saved ? (
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-1.5">
              {rangeLabel ? (
                <>
                  <Icon icon={Clock} size={13} tone="muted" accessible={false} />
                  <Text variant="caption" numeric className="text-muted-foreground">{rangeLabel}</Text>
                </>
              ) : null}
            </View>
            <Button
              size="xs"
              variant="outline"
              leftIcon={<Icon icon={Bookmark} size={13} tone="foreground" accessible={false} />}
              loading={saveMutation.isPending && saveMutation.variables?.lessonId === entry.id}
              disabled={saveMutation.isPending}
              onPress={() => saveMutation.mutate({ lessonId: entry.id, saved: false })}
            >
              {t('personal.save')}
            </Button>
          </View>
        ) : undefined;

        return (
          <LessonCard
            key={entry.id}
            lesson={summary}
            subtitle={rangeLabel}
            statusBadge={statusBadge}
            originBadge={originBadge}
            footer={customFooter}
            onSelectLesson={() => openEntry(entry)}
          />
        );
      })}

      {!library.isPending && !library.isError && items.length === 0 ? (
        <EmptyState
          icon={<Icon icon={PlayCircle} tone="muted" accessible={false} />}
          title={t(link ? 'personal.none' : 'personal.mine')}
          message={t('personal.empty')}
          action={
            link ? (
              <Button
                variant="default"
                leftIcon={
                  <Icon
                    icon={Plus}
                    size={16}
                    tone="primaryForeground"
                    accessible={false}
                  />
                }
                onPress={() => router.push(buildPersonalCreateRoute(link))}
              >
                {t('personal.createFromVideo')}
              </Button>
            ) : undefined
          }
        />
      ) : null}

      {link && !library.isPending && items.length > 0 ? (
        <Button
          variant="outline"
          fullWidth
          leftIcon={<Icon icon={Plus} size={16} tone="foreground" accessible={false} />}
          onPress={() => router.push(buildPersonalCreateRoute(link))}
        >
          {t('personal.createAnotherSegment')}
        </Button>
      ) : null}

      <LessonModePickerSheet
        open={Boolean(selectedEntry)}
        onClose={() => {
          setSelectedEntry(null);
          setSelectedDetail(null);
        }}
        lesson={pickerSummary}
        modes={pickerModes}
        canToggleSave={canToggleSheetSave}
        saved={Boolean(selectedEntry?.saved)}
        saving={saveMutation.isPending}
        onToggleSave={
          selectedEntry && canToggleSheetSave
            ? () => saveMutation.mutate({ lessonId: selectedEntry.id, saved: selectedEntry.saved })
            : undefined
        }
        canRemove={Boolean(selectedEntry && selectedEntry.origin === 'CREATED' && selectedEntry.saved)}
        removing={removeMutation.isPending && removeMutation.variables === selectedEntry?.id}
        onRemove={selectedEntry ? () => confirmRemove(selectedEntry) : undefined}
        onSelectMode={(activityId) => {
          if (!selectedEntry) return;
          const targetLessonId = selectedEntry.id;
          setSelectedEntry(null);
          setSelectedDetail(null);
          router.push(buildLessonActivityRoute({ lessonId: targetLessonId, activityId }));
        }}
      />
    </ScrollView>
  );
}
