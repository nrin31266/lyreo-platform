import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ChevronDown,
  Settings2,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import type { PlaybackController } from '@/media';
import { APP_ROUTES, buildCurriculumPathRoute, buildLessonRoute, parseCurriculumContext } from '@/navigation/routes';
import { getLessonActivity, getLessonDetail, type LessonActivityOptions } from './api';
import {
  LessonModePickerSheet,
  activityModeIcon,
} from './components/lesson-mode-picker-sheet';
import { LessonModeSettingsSheet } from './components/lesson-mode-settings-sheet';
import { YouTubeKaraokeOverlay } from './components/youtube-karaoke-overlay';
import { DictationPractice } from './dictation/dictation-practice';
import { LessonMediaPlayer } from './lesson-media-player';
import { useLessonModeSettings } from './lesson-mode-settings-store';
import { LessonWordSheet, type LessonWordSelection } from './lesson-word-sheet';
import { ShadowingPractice } from './shadowing/shadowing-practice';
import type { LessonActivityType, LessonAnnotation, LessonSentence, LessonWord } from './types';
import { WatchPractice } from './watch/watch-practice';

export function LessonActivityScreen() {
  const { t } = useTranslation('mobile');
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const params = useLocalSearchParams<{ lessonId: string; activityId: string; curriculumContext?: string | string[] }>();
  const lessonId = Array.isArray(params.lessonId) ? params.lessonId[0] : params.lessonId;
  const routeActivityId = Array.isArray(params.activityId) ? params.activityId[0] : params.activityId;
  const [selectedActivityId, setSelectedActivityId] = useState(routeActivityId);
  const [clearedCurriculumContext, setClearedCurriculumContext] = useState(false);

  useEffect(() => {
    setSelectedActivityId(routeActivityId);
  }, [lessonId, routeActivityId]);

  useEffect(() => {
    setClearedCurriculumContext(false);
  }, [lessonId, params.curriculumContext]);

  const activityId = selectedActivityId || routeActivityId;
  const parsedContext = useMemo(
    () => (clearedCurriculumContext ? null : parseCurriculumContext(params.curriculumContext)),
    [clearedCurriculumContext, params.curriculumContext],
  );
  const curriculumContext = parsedContext?.contentType === 'LESSON' ? parsedContext : undefined;
  const sentenceIds = curriculumContext?.config?.sentenceIds;
  const router = useRouter();
  const client = useApiClient();
  const preferences = useLearnerPreferences();

  const { settings: watchSettings } = useLessonModeSettings('WATCH');
  const { settings: dictationSettings } = useLessonModeSettings('DICTATION');

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [controller, setController] = useState<PlaybackController | null>(null);
  const [wordSelection, setWordSelection] = useState<LessonWordSelection | null>(null);
  const [dismissedUpgrade, setDismissedUpgrade] = useState(false);

  const controllerRef = useRef(controller);
  controllerRef.current = controller;

  useEffect(() => {
    setWordSelection(null);
  }, [activityId, lessonId]);

  const detail = useQuery({
    queryKey: queryKeys.lessons.detail(lessonId),
    staleTime: 60_000,
    queryFn: ({ signal }) => getLessonDetail(client, lessonId, signal),
    enabled: Boolean(lessonId),
  });
  const matchedActivity = detail.data?.activities.find((item) => item.id === activityId);
  const activityType = matchedActivity?.activityType;
  const supportedActivity = Boolean(matchedActivity?.enabled)
    && (activityType === 'WATCH' || activityType === 'DICTATION' || activityType === 'SHADOWING');

  const activityOptions = useMemo<LessonActivityOptions>(() => ({
    hintLevel: activityType === 'DICTATION' ? dictationSettings.hintLevel : undefined,
    properNounHints: activityType === 'DICTATION' ? dictationSettings.properNounHints : undefined,
    wordPool: activityType === 'DICTATION' ? dictationSettings.wordPool : undefined,
    sentenceIds,
  }), [
    activityType,
    dictationSettings.hintLevel,
    dictationSettings.properNounHints,
    dictationSettings.wordPool,
    sentenceIds,
  ]);

  const activityKey = useMemo(
    () => queryKeys.lessons.activity(lessonId, activityId, activityOptions as Record<string, unknown>),
    [activityId, activityOptions, lessonId],
  );
  const activity = useQuery({
    queryKey: activityKey,
    queryFn: ({ signal }) => getLessonActivity(client, lessonId, activityId, activityOptions, signal),
    enabled: Boolean(lessonId && activityId && supportedActivity),
    placeholderData: (previous, previousQuery) =>
      previous && previous.lessonId === lessonId
      && previous.activity.id === activityId
      && JSON.stringify(previousQuery?.queryKey[5] && (previousQuery.queryKey[5] as LessonActivityOptions).sentenceIds) === JSON.stringify(sentenceIds)
        ? previous : undefined,
  });

  const publishController = useCallback((next: PlaybackController) => setController(next), []);
  const openAnnotation = useCallback((sentence: LessonSentence, annotation: LessonAnnotation) => {
    setWordSelection({ sentence, annotation, term: annotation.canonicalForm || annotation.surface });
  }, []);
  const openWord = useCallback((sentence: LessonSentence, word: LessonWord) => {
    setWordSelection({ sentence, term: word.surfaceText });
  }, []);
  const openWordTerm = useCallback((sentence: LessonSentence, term: string) => {
    setWordSelection({ sentence, term });
  }, []);

  const goBack = lessonId ? buildLessonRoute({ lessonId, curriculumContext }) : APP_ROUTES.tabs.learn;
  const pathId = curriculumContext?.pathId;

  const navigateBack = useCallback(() => {
    controllerRef.current?.clearLoopRange();
    void controllerRef.current?.pause();
    if (pathId) router.dismissTo(buildCurriculumPathRoute(pathId));
    else if (router.canGoBack()) router.back();
    else router.replace(APP_ROUTES.tabs.learn);
  }, [pathId, router]);

  const handleReloadLesson = useCallback(() => {
    void detail.refetch();
    void activity.refetch();
  }, [activity, detail]);

  const handleSelectMode = useCallback((nextActivityId: string) => {
    if (nextActivityId === activityId) {
      setModeSheetOpen(false);
      return;
    }
    controllerRef.current?.clearLoopRange();
    controllerRef.current?.setStopAtMs?.(null);
    void controllerRef.current?.pause();
    setModeSheetOpen(false);
    const nextMode = detail.data?.activities.find((item) => item.id === nextActivityId)?.activityType;
    const requiredMode = curriculumContext?.config?.activityType;
    const shouldClearCurriculum = Boolean(requiredMode && nextMode !== requiredMode);
    setSelectedActivityId(nextActivityId);
    if (shouldClearCurriculum) {
      setClearedCurriculumContext(true);
    }
    if (typeof router.setParams === 'function') {
      router.setParams(
        shouldClearCurriculum
          ? { activityId: nextActivityId, curriculumContext: '' }
          : { activityId: nextActivityId },
      );
    }
  }, [activityId, curriculumContext, detail.data, router]);

  const youtubeTopOverlay = useMemo(() => (
    <View pointerEvents="box-none" className="flex-row items-center justify-between gap-2 px-3 pt-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(curriculumContext ? 'curriculum.returnToPath' : 'lessons.backToLibrary')}
        hitSlop={8}
        onPress={navigateBack}
        className="h-9 w-9 items-center justify-center rounded-full bg-black/60"
      >
        <Icon icon={ArrowLeft} size={18} color="white" accessible={false} />
      </Pressable>
    </View>
  ), [curriculumContext, navigateBack, t]);

  const rawSentences = activity.data?.sentences;
  const sentences = useMemo(() => rawSentences ?? [], [rawSentences]);

  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);
  const handleCloseModeSheet = useCallback(() => setModeSheetOpen(false), []);
  const handleCloseWordSheet = useCallback(() => setWordSelection(null), []);
  const practiceScrollStyle = useMemo(
    () => ({ paddingHorizontal: 10, paddingBottom: Math.max(insets.bottom, 24) + 16, gap: 12 }),
    [insets.bottom],
  );
  const pickerLesson = useMemo(
    () => (detail.data ? {
      id: detail.data.id,
      title: detail.data.title,
      sourceType: detail.data.sourceType,
      cefr: detail.data.cefr,
      channelTitle: detail.data.channelTitle,
      sentenceCount: detail.data.sentences?.length ?? 0,
      progress: detail.data.progress,
    } : null),
    [detail.data],
  );

  const subtitleOverlayNode = useMemo(() => {
    if (activityType !== 'WATCH' || !watchSettings.videoSubtitleOverlay || sentences.length === 0) {
      return null;
    }
    return (
      <YouTubeKaraokeOverlay
        sentences={sentences}
        controller={controller}
        enabled
        karaokeWords={watchSettings.karaokeHighlighting}
        showTranslation={watchSettings.showTranslation}
      />
    );
  }, [
    activityType,
    controller,
    sentences,
    watchSettings.karaokeHighlighting,
    watchSettings.showTranslation,
    watchSettings.videoSubtitleOverlay,
  ]);

  if (detail.isLoading) {
    return <Screen scroll={false} className="justify-center"><LoadingState label={t('lessons.loadingActivity')} /></Screen>;
  }

  const forbiddenError = activity.error instanceof ApiError && activity.error.kind === 'forbidden'
    ? activity.error
    : null;
  const blockerError = detail.error ?? forbiddenError;
  const forbidden = blockerError instanceof ApiError && blockerError.kind === 'forbidden' ? blockerError : null;
  if (detail.isError || !detail.data || !supportedActivity || !activityType || forbidden) {
    return (
      <Screen scroll={false} contentClassName="gap-3">
        <BackButton label={t(pathId ? 'settings.back' : 'lessons.backToOverview')}
          fallbackHref={pathId ? buildCurriculumPathRoute(pathId) : goBack} />
        <ErrorState
          message={t(forbidden ? 'lessons.lockedMessage' : 'lessons.activityLoadFailed')}
          onRetry={forbidden || (!blockerError && !supportedActivity) ? undefined : handleReloadLesson}
        />
        {forbidden ? <UpgradePromptSheet open={!dismissedUpgrade} onClose={() => setDismissedUpgrade(true)} error={forbidden} /> : null}
      </Screen>
    );
  }

  const isYouTube = detail.data.sourceType === 'YOUTUBE' && Boolean(detail.data.videoId);
  const baseVideoHeight = Math.min(248, Math.max(196, Math.round((windowWidth * 9) / 16)));
  const isAdPlaying = Boolean(controller?.isAdPlaying);
  const videoHeight = (activityType === 'DICTATION' || activityType === 'SHADOWING') && !isAdPlaying
    ? Math.min(184, baseVideoHeight)
    : baseVideoHeight;

  const ActiveModeIcon = activityModeIcon(activityType);

  const modeSwitcherButton = (variant: 'youtube' | 'audio') => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('lessons.switchModeTitle')}
      onPress={() => setModeSheetOpen(true)}
      className="min-w-0 flex-1 flex-row items-center gap-2 py-0.5 active:opacity-80"
    >
      <Icon icon={ActiveModeIcon} size={18} tone="primary" accessible={false} />
      <Text
        variant={variant === 'youtube' ? 'h3' : 'subtitle'}
        numberOfLines={1}
        accessibilityRole="header"
        className="min-w-0 shrink font-bold text-foreground"
      >
        {detail.data.title}
      </Text>
      <Icon icon={ChevronDown} size={16} tone="muted" accessible={false} />
    </Pressable>
  );

  return (
    <Screen scroll={false} edges={['top', 'bottom']} padded={false} contentWidth="full" contentClassName="flex-1 gap-1.5">
      {isYouTube ? (
        <>
          <LessonMediaPlayer
            lesson={detail.data}
            defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed}
            onControllerChange={publishController}
            hideBarForYouTube
            fullBleed
            videoHeight={videoHeight}
            topOverlay={youtubeTopOverlay}
            subtitleOverlayNode={subtitleOverlayNode}
          />
          <View className="flex-row items-center justify-between gap-2 px-2.5 pt-0.5">
            {modeSwitcherButton('youtube')}
            <IconButton
              accessibilityLabel={t('lessons.settings.button')}
              variant="ghost"
              size="sm"
              icon={<Icon icon={Settings2} size={18} />}
              onPress={() => setSettingsOpen(true)}
            />
          </View>
        </>
      ) : (
        <>
          <View className="flex-row items-center gap-2 px-2.5 pt-1">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(curriculumContext ? 'curriculum.returnToPath' : 'lessons.backToLibrary')}
              hitSlop={8}
              onPress={navigateBack}
              className="h-9 w-9 shrink-0 items-center justify-center rounded-full active:bg-muted"
            >
              <Icon icon={ArrowLeft} size={20} tone="foreground" accessible={false} />
            </Pressable>
            <View className="min-w-0 flex-1">
              {modeSwitcherButton('audio')}
            </View>
            <IconButton
              accessibilityLabel={t('lessons.settings.button')}
              variant="ghost"
              size="sm"
              icon={<Icon icon={Settings2} size={18} />}
              onPress={() => setSettingsOpen(true)}
            />
          </View>

          <LessonMediaPlayer
            lesson={detail.data}
            defaultPlaybackSpeed={preferences.preferences.defaultPlaybackSpeed}
            onControllerChange={publishController}
            hideBarForYouTube
            hideBarForAudio
            compactBar
          />
        </>
      )}

      {curriculumContext ? <View className="px-2.5"><CurriculumStudyBanner context={curriculumContext} /></View> : null}
      {activity.isLoading ? (
        <View className="flex-1 justify-center">
          <LoadingState label={t('lessons.loadingActivity')} />
        </View>
      ) : activity.isError || !activity.data ? (
        <View className="flex-1 justify-center px-4">
          <ErrorState
            message={t('lessons.activityLoadFailed')}
            onRetry={handleReloadLesson}
          />
        </View>
      ) : activityType === 'DICTATION' ? (
        <KeyboardAwareScrollView
          className="flex-1"
          bottomOffset={120}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={practiceScrollStyle}
        >
          <DictationPractice
            key={activityId}
            lessonId={lessonId}
            activityId={activityId}
            data={activity.data}
            queryKey={activityKey}
            controller={controller}
            onAnnotation={openAnnotation}
            onLookupWord={openWordTerm}
            isUpdating={activity.isPlaceholderData}
            curriculumContext={curriculumContext}
          />
        </KeyboardAwareScrollView>
      ) : activityType === 'SHADOWING' ? (
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={practiceScrollStyle}
        >
          <ShadowingPractice
            key={activityId}
            lessonId={lessonId}
            activityId={activityId}
            data={activity.data}
            queryKey={activityKey}
            controller={controller}
            curriculumContext={curriculumContext}
            onAnnotation={openAnnotation}
            onLookupWord={openWordTerm}
            onReloadLesson={handleReloadLesson}
            onNavigateBack={navigateBack}
          />
        </ScrollView>
      ) : (
        <WatchPractice
          lessonTitle={detail.data.title}
          key={activityId}
          lessonId={lessonId}
          activityId={activityId}
          data={activity.data}
          controller={controller}
          isYouTube={isYouTube}
          curriculumContext={curriculumContext}
          onAnnotation={openAnnotation}
          onLookupWord={openWord}
        />
      )}

      <LessonModeSettingsSheet
        open={settingsOpen}
        mode={activityType as LessonActivityType}
        isYouTube={isYouTube}
        onClose={handleCloseSettings}
      />

      <LessonModePickerSheet
        open={modeSheetOpen}
        onClose={handleCloseModeSheet}
        lesson={pickerLesson}
        modes={detail.data.activities}
        currentActivityId={activityId}
        assignmentHint={curriculumContext?.config?.activityType && !curriculumContext.practiceOnly
          ? t('curriculumStudy.modeSwitch', { mode: t(`lessons.activities.${curriculumContext.config.activityType}`) })
          : undefined}
        title={t('lessons.switchModeTitle')}
        onSelectMode={handleSelectMode}
      />

      {wordSelection ? (
        <LessonWordSheet
          key={wordSelection.sentence.id + ':' + wordSelection.term}
          selection={wordSelection}
          lessonId={lessonId}
          revision={detail.data.revision}
          onClose={handleCloseWordSheet}
        />
      ) : null}
    </Screen>
  );
}
