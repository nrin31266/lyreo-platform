import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Pause, Play, RefreshCw, Repeat, Scissors } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ActionFooter } from '@/components/ui/action-footer';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import type { PlaybackController } from '@/media/types';
import { YouTubePlayer } from '@/media/youtube-player';
import {
  buildLearnTabRoute,
  buildPersonalProgressRoute,
} from '@/navigation/routes';
import { SpinningLoader } from './components/live-status-indicators';
import { VideoRangeTimeline } from './components/video-range-timeline';
import { requestLearnTab } from './learn-tab-intent';
import {
  createPersonalLesson,
  extractYouTubeLink,
  formatClockMs,
  getPersonalLibrary,
  inspectPersonalVideo,
  parseClockMs,
  PERSONAL_MAX_DURATION_MS,
  PERSONAL_MIN_DURATION_MS,
  personalErrorKey,
  savePersonalLesson,
  upsertPersonalEntryInLibrary,
  type PersonalLessonEntry,
  type PersonalLibrary,
} from './personal-api';

function LivePlayheadClock({
  controller,
  initialMs,
}: {
  controller: PlaybackController | null;
  initialMs: number;
}) {
  const [ms, setMs] = useState(initialMs);
  useEffect(() => {
    setMs(controller ? controller.getPositionMs?.() ?? controller.positionMs : initialMs);
    if (!controller?.subscribePosition) return;
    return controller.subscribePosition(setMs);
  }, [controller, initialMs]);
  return (
    <Text variant="caption" numeric className="font-semibold text-foreground">
      {formatClockMs(ms)}
    </Text>
  );
}

function RangeEditorSkeleton() {
  return (
    <View className="gap-3">
      <Skeleton className="h-[188px] w-full rounded-xl" />
      <Skeleton className="h-12 w-full rounded-lg" />
      <View className="flex-row gap-2">
        <Skeleton className="h-9 flex-1 rounded-md" />
        <Skeleton className="h-9 flex-1 rounded-md" />
        <Skeleton className="h-9 flex-1 rounded-md" />
      </View>
      <View className="flex-row gap-3">
        <Skeleton className="h-11 flex-1 rounded-xl" />
        <Skeleton className="h-11 flex-1 rounded-xl" />
      </View>
    </View>
  );
}

export function PersonalCreateScreen() {
  const { t } = useTranslation('mobile');
  const client = useApiClient();
  const queryClient = useQueryClient();
  const router = useRouter();
  const params = useLocalSearchParams<{ link?: string }>();
  const initialParamLink = extractYouTubeLink(typeof params.link === 'string' ? params.link : '');

  const [draftLink, setDraftLink] = useState(initialParamLink);
  const [activeLink, setActiveLink] = useState(initialParamLink);
  const [from, setFrom] = useState('0:00');
  const [to, setTo] = useState('12:00');
  const [looping, setLooping] = useState(false);
  const [controller, setController] = useState<PlaybackController | null>(null);
  const playerRef = useRef<PlaybackController | null>(null);

  const navigateBackToMine = useCallback(() => {
    try {
      playerRef.current?.pause();
    } catch {
      // Best-effort pause before popping create screen.
    }
    requestLearnTab('mine');
    if (typeof (router as { canGoBack?: () => boolean }).canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace(buildLearnTabRoute('mine'));
    }
  }, [router]);

  useEffect(() => {
    if (!initialParamLink) return;
    setDraftLink(initialParamLink);
    setActiveLink(initialParamLink);
  }, [initialParamLink]);

  const library = useQuery({
    queryKey: queryKeys.lessons.personal(activeLink),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getPersonalLibrary(client, activeLink, signal),
    retry: false,
  });

  const inspection = useQuery({
    queryKey: queryKeys.lessons.personalInspect(activeLink),
    enabled: Boolean(activeLink),
    staleTime: 600_000,
    retry: false,
    queryFn: ({ signal }) => inspectPersonalVideo(client, activeLink, signal),
  });

  const video = inspection.data;

  useEffect(() => {
    if (!video) return;
    setFrom('0:00');
    setTo(formatClockMs(Math.min(PERSONAL_MAX_DURATION_MS, video.durationMs)));
    setLooping(false);
  }, [video]);

  const items = library.data?.items ?? [];
  const rawStart = parseClockMs(from);
  const startMs = Number.isFinite(rawStart) ? Math.max(0, rawStart) : 0;
  const endMs = video && to === formatClockMs(video.durationMs) && video.durationMs - startMs <= PERSONAL_MAX_DURATION_MS
    ? video.durationMs
    : parseClockMs(to);
  const valid = Boolean(
    video
    && video.embedAllowed
    && video.durationMs >= PERSONAL_MIN_DURATION_MS
    && Number.isFinite(rawStart)
    && Number.isFinite(endMs)
    && startMs >= 0
    && endMs <= video.durationMs
    && endMs - startMs >= PERSONAL_MIN_DURATION_MS
    && endMs - startMs <= PERSONAL_MAX_DURATION_MS,
  );
  const existing = valid
    ? items.find((item) => item.startMs === startMs && item.endMs === endMs && item.state !== 'FAILED')
    : undefined;

  useEffect(() => {
    if (!controller) return;
    if (looping && valid) {
      controller.setLoopRange({ startMs, endMs });
    } else {
      controller.clearLoopRange();
    }
  }, [controller, endMs, looping, startMs, valid]);

  const submit = useMutation({
    mutationFn: async () => {
      if (existing?.state === 'READY' && !existing.saved) {
        const saved = await savePersonalLesson(client, existing.id);
        return { kind: 'saved' as const, id: saved.id, entry: { ...existing, saved: true } };
      }
      if (existing) {
        return { kind: 'existing' as const, id: existing.id, entry: existing };
      }
      const res = await createPersonalLesson(client, activeLink, startMs, endMs);
      const optimistic: PersonalLessonEntry = {
        id: res.id,
        title: video?.title ?? activeLink,
        videoId: video?.videoId ?? null,
        startMs,
        endMs,
        saved: true,
        state: 'QUEUED',
        operation: 'PREPARE',
        step: 'SOURCE_PREPARE',
        progress: 0,
        startedAt: new Date().toISOString(),
        imageUrl: video?.videoId ? `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg` : null,
        sourceType: 'YOUTUBE',
        origin: 'CREATED',
      };
      return { kind: 'created' as const, id: res.id, entry: optimistic };
    },
    onSuccess: (result) => {
      queryClient.setQueryData(queryKeys.lessons.personalStatus(result.id), result.entry);
      queryClient.setQueryData<PersonalLibrary>(
        queryKeys.lessons.personal(''),
        (existingShelf) => upsertPersonalEntryInLibrary(existingShelf, result.entry, {
          decrementRemaining: result.kind === 'created',
          fallbackQuota: library.data
            ? { remaining: library.data.remaining, dailyLimit: library.data.dailyLimit }
            : undefined,
        }),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
      if (result.kind === 'created') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() });
      }
      if (result.kind === 'saved') {
        navigateBackToMine();
        return;
      }
      router.replace(buildPersonalProgressRoute(result.id));
    },
  });

  const resetSubmit = submit.reset;
  const applyRange = useCallback((nextStart: number, nextEnd: number) => {
    resetSubmit();
    setFrom(formatClockMs(nextStart));
    setTo(formatClockMs(nextEnd));
  }, [resetSubmit]);

  const handleSeek = useCallback((atMs: number) => {
    playerRef.current?.seekTo(atMs);
  }, []);

  const markEdge = useCallback((edge: 'start' | 'end') => {
    if (!video) return;
    const pos = Math.round(playerRef.current?.getPositionMs?.() ?? playerRef.current?.positionMs ?? 0);
    const clampedPos = Math.max(0, Math.min(video.durationMs, pos));
    if (edge === 'start') {
      const nextEnd = Number.isFinite(endMs) && endMs - clampedPos >= PERSONAL_MIN_DURATION_MS && endMs - clampedPos <= PERSONAL_MAX_DURATION_MS
        ? endMs
        : Math.min(video.durationMs, clampedPos + Math.min(PERSONAL_MAX_DURATION_MS, Math.max(PERSONAL_MIN_DURATION_MS, Number.isFinite(endMs) ? endMs - startMs : 120_000)));
      applyRange(clampedPos, nextEnd);
    } else {
      const nextStart = Number.isFinite(rawStart) && clampedPos - startMs >= PERSONAL_MIN_DURATION_MS && clampedPos - startMs <= PERSONAL_MAX_DURATION_MS
        ? startMs
        : Math.max(0, clampedPos - Math.min(PERSONAL_MAX_DURATION_MS, Math.max(PERSONAL_MIN_DURATION_MS, Number.isFinite(endMs) ? endMs - startMs : 120_000)));
      applyRange(nextStart, clampedPos);
    }
  }, [applyRange, endMs, rawStart, startMs, video]);

  const nudgeEdge = useCallback((edge: 'start' | 'end', deltaMs: number) => {
    if (!video) return;
    if (edge === 'start') {
      const curEnd = Number.isFinite(endMs) ? endMs : Math.min(video.durationMs, PERSONAL_MAX_DURATION_MS);
      const nextStart = Math.max(
        Math.max(0, curEnd - PERSONAL_MAX_DURATION_MS),
        Math.min(curEnd - PERSONAL_MIN_DURATION_MS, startMs + deltaMs),
      );
      applyRange(nextStart, curEnd);
      playerRef.current?.seekTo(nextStart);
    } else {
      const nextEnd = Math.max(
        startMs + PERSONAL_MIN_DURATION_MS,
        Math.min(Math.min(video.durationMs, startMs + PERSONAL_MAX_DURATION_MS), (Number.isFinite(endMs) ? endMs : startMs + PERSONAL_MIN_DURATION_MS) + deltaMs),
      );
      applyRange(startMs, nextEnd);
      playerRef.current?.seekTo(Math.max(startMs, nextEnd - 3000));
    }
  }, [applyRange, endMs, startMs, video]);

  const handleLoadLink = useCallback(() => {
    const normalized = extractYouTubeLink(draftLink);
    if (!normalized) return;
    submit.reset();
    if (normalized === activeLink) {
      void inspection.refetch();
      return;
    }
    setActiveLink(normalized);
  }, [activeLink, draftLink, inspection, submit]);

  const linkValid = Boolean(extractYouTubeLink(draftLink));
  const selectedDurationMs = valid ? endMs - startMs : 0;
  const isFullVideo = Boolean(video && startMs === 0 && video.durationMs <= PERSONAL_MAX_DURATION_MS && endMs === video.durationMs);

  return (
    <Screen scroll={false} edges={['top']}>
      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-2 pb-4"
      >
        <View className="flex-row items-center justify-between gap-2">
          <BackButton
            label={t('personal.backToMine')}
            fallbackHref={buildLearnTabRoute('mine')}
            onPress={navigateBackToMine}
          />
          {library.data ? (
            <Badge
              tone={library.data.remaining > 0 ? 'primary' : 'warning'}
              label={`${library.data.remaining}/${library.data.dailyLimit}`}
              accessibilityLabel={t('personal.quota', {
                remaining: library.data.remaining,
                dailyLimit: library.data.dailyLimit,
              })}
            />
          ) : null}
        </View>

        <Text variant="h2" accessibilityRole="header">
          {t('personal.createTitle')}
        </Text>

        <View className="flex-row items-center gap-2">
          <Input
            containerClassName="min-w-0 flex-1"
            accessibilityLabel={t('personal.linkLabel')}
            placeholder={t('personal.linkPlaceholder')}
            value={draftLink}
            onChangeText={setDraftLink}
            onSubmitEditing={handleLoadLink}
            returnKeyType="go"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={2048}
          />
          <IconButton
            accessibilityLabel={t('personal.checkVideo')}
            variant="outline"
            size="md"
            disabled={!linkValid || inspection.isFetching}
            icon={
              inspection.isFetching
                ? <SpinningLoader icon={RefreshCw} size={18} tone="primary" />
                : <Icon icon={RefreshCw} size={18} tone={linkValid ? 'foreground' : 'muted'} accessible={false} />
            }
            onPress={handleLoadLink}
          />
        </View>

        {!activeLink ? (
          <Card variant="subtle" className="gap-1">
            <Text variant="subtitle" className="font-semibold text-foreground">
              {t('personal.createFromYoutube')}
            </Text>
            <Text variant="caption" className="text-muted-foreground">
              {t('personal.empty')}
            </Text>
          </Card>
        ) : null}

        {activeLink && inspection.isPending ? <RangeEditorSkeleton /> : null}

        {activeLink && inspection.isError ? (
          <AlertBanner
            tone="error"
            message={t('personal.retry')}
            actionLabel={t('personal.retry')}
            onAction={() => void inspection.refetch()}
          />
        ) : null}

        {video && (!video.embedAllowed || video.durationMs < PERSONAL_MIN_DURATION_MS) ? (
          <AlertBanner tone="error" message={t('personal.unavailable')} />
        ) : null}

        {video && video.embedAllowed && video.durationMs >= PERSONAL_MIN_DURATION_MS ? (
          <View className="gap-2">
            <Text variant="subtitle" numberOfLines={2} className="font-bold leading-5 text-foreground">
              {video.title}
            </Text>

            <YouTubePlayer
              ref={playerRef}
              videoId={video.videoId}
              height={186}
              sourceStartMs={0}
              sourceEndMs={video.durationMs}
              emitPositionState={false}
              onControllerChange={setController}
            />

            <Card variant="subtle" padding="sm" className="gap-2">
              <View className="flex-row items-center justify-between gap-2">
                <Text variant="caption" numeric className="font-semibold text-primary">
                  {valid
                    ? t('personal.selectedDuration', { duration: formatClockMs(selectedDurationMs) })
                    : t('personal.invalid')}
                </Text>
                <LivePlayheadClock controller={controller} initialMs={startMs} />
              </View>

              <VideoRangeTimeline
                durationMs={video.durationMs}
                startMs={valid ? startMs : 0}
                endMs={valid ? endMs : Math.min(video.durationMs, PERSONAL_MAX_DURATION_MS)}
                minMs={PERSONAL_MIN_DURATION_MS}
                maxMs={PERSONAL_MAX_DURATION_MS}
                existingSegments={items
                  .filter((item) => item.state === 'READY')
                  .map((item) => ({ id: item.id, startMs: item.startMs, endMs: item.endMs }))}
                subscribePosition={controller?.subscribePosition}
                onChange={applyRange}
                onSeek={handleSeek}
              />

              {items.some((item) => item.state === 'READY') ? (
                <Text variant="micro" numberOfLines={1} className="text-muted-foreground">
                  {t('personal.range', { duration: formatClockMs(video.durationMs) })}
                </Text>
              ) : null}

              <View className="flex-row items-center gap-1.5">
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t(controller?.isPlaying ? 'media.pause' : 'media.play')}
                  disabled={!controller || controller.isLoading}
                  onPress={() => (controller?.isPlaying ? controller.pause() : controller?.play())}
                  className="h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface active:opacity-75 disabled:opacity-40"
                >
                  <Icon
                    icon={controller?.isPlaying ? Pause : Play}
                    size={15}
                    tone="foreground"
                    accessible={false}
                  />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('personal.loop')}
                  accessibilityState={{ selected: looping }}
                  disabled={!valid}
                  onPress={() => setLooping((value) => !value)}
                  className={looping
                    ? 'h-9 w-9 items-center justify-center rounded-lg border border-primary bg-primary-subtle active:opacity-75'
                    : 'h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface active:opacity-75 disabled:opacity-40'}
                >
                  <Icon
                    icon={Repeat}
                    size={15}
                    tone={looping ? 'primary' : 'foreground'}
                    accessible={false}
                  />
                </Pressable>
                <Button
                  size="xs"
                  variant="outline"
                  className="h-9 flex-1 px-2"
                  leftIcon={<Icon icon={Scissors} size={12} tone="foreground" accessible={false} />}
                  onPress={() => markEdge('start')}
                >
                  {t('personal.markStart')}
                </Button>
                <Button
                  size="xs"
                  variant="outline"
                  className="h-9 flex-1 px-2"
                  leftIcon={<Icon icon={Scissors} size={12} tone="foreground" accessible={false} />}
                  onPress={() => markEdge('end')}
                >
                  {t('personal.markEnd')}
                </Button>
                {video.durationMs <= PERSONAL_MAX_DURATION_MS ? (
                  <Button
                    size="xs"
                    variant={isFullVideo ? 'soft' : 'outline'}
                    className="h-9 px-2.5"
                    leftIcon={
                      <Icon
                        icon={Check}
                        size={12}
                        tone={isFullVideo ? 'primary' : 'foreground'}
                        accessible={false}
                      />
                    }
                    onPress={() => applyRange(0, video.durationMs)}
                  >
                    {t('personal.fullVideo')}
                  </Button>
                ) : null}
              </View>

              <View className="flex-row gap-2">
                <View className="min-w-0 flex-1 gap-1">
                  <Text variant="micro" className="font-semibold text-muted-foreground">
                    {t('personal.from')}
                  </Text>
                  <View className="h-10 flex-row items-center rounded-xl border border-input bg-surface px-1">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('personal.from')} -5s`}
                      onPress={() => nudgeEdge('start', -5000)}
                      className="h-8 min-w-[36px] items-center justify-center rounded-lg px-1.5 active:bg-muted"
                    >
                      <Text variant="micro" numeric className="font-semibold text-muted-foreground">-5s</Text>
                    </Pressable>
                    <TextInput
                      accessibilityLabel={t('personal.from')}
                      value={from}
                      onChangeText={setFrom}
                      maxLength={6}
                      keyboardType="numbers-and-punctuation"
                      autoCorrect={false}
                      className="min-w-0 flex-1 py-0 text-center text-sm font-semibold text-foreground"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('personal.from')} +5s`}
                      onPress={() => nudgeEdge('start', 5000)}
                      className="h-8 min-w-[36px] items-center justify-center rounded-lg px-1.5 active:bg-muted"
                    >
                      <Text variant="micro" numeric className="font-semibold text-muted-foreground">+5s</Text>
                    </Pressable>
                  </View>
                </View>

                <View className="min-w-0 flex-1 gap-1">
                  <Text variant="micro" className="font-semibold text-muted-foreground">
                    {t('personal.to')}
                  </Text>
                  <View className="h-10 flex-row items-center rounded-xl border border-input bg-surface px-1">
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('personal.to')} -5s`}
                      onPress={() => nudgeEdge('end', -5000)}
                      className="h-8 min-w-[36px] items-center justify-center rounded-lg px-1.5 active:bg-muted"
                    >
                      <Text variant="micro" numeric className="font-semibold text-muted-foreground">-5s</Text>
                    </Pressable>
                    <TextInput
                      accessibilityLabel={t('personal.to')}
                      value={to}
                      onChangeText={setTo}
                      maxLength={6}
                      keyboardType="numbers-and-punctuation"
                      autoCorrect={false}
                      className="min-w-0 flex-1 py-0 text-center text-sm font-semibold text-foreground"
                    />
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`${t('personal.to')} +5s`}
                      onPress={() => nudgeEdge('end', 5000)}
                      className="h-8 min-w-[36px] items-center justify-center rounded-lg px-1.5 active:bg-muted"
                    >
                      <Text variant="micro" numeric className="font-semibold text-muted-foreground">+5s</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            </Card>

            {!valid ? <AlertBanner tone="error" message={t('personal.invalid')} /> : null}
            {submit.isError ? <AlertBanner tone="error" message={t(personalErrorKey(submit.error))} /> : null}

            <Text variant="micro" className="text-muted-foreground">
              {t('personal.notice')}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      {video && video.embedAllowed && video.durationMs >= PERSONAL_MIN_DURATION_MS ? (
        <ActionFooter keyboardAware>
          <Button
            fullWidth
            loading={submit.isPending}
            disabled={!valid || submit.isPending || Boolean(existing?.saved)}
            onPress={() => submit.mutate()}
          >
            {t(existing?.saved ? 'personal.saved' : existing ? 'personal.save' : 'personal.create')}
          </Button>
        </ActionFooter>
      ) : null}
    </Screen>
  );
}
