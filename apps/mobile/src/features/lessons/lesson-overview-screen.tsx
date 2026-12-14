import { Button } from '@/components/ui/button';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, CircleCheck, Flag, Headphones, Lock, Mic2, PlayCircle } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { ErrorState } from '@/components/states/error-state';
import { LoadingState } from '@/components/states/loading-state';
import { CefrBadge } from '@/components/study/study-badges';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { formatTimeMs } from '@/media/types';
import { CurriculumStudyBanner } from '@/features/curriculum/curriculum-study';
import { APP_ROUTES, buildCurriculumPathRoute, buildLessonActivityRoute, parseCurriculumContext } from '@/navigation/routes';
import { getLessonDetail } from './api';
import type { LessonActivityProgress, LessonActivityType } from './types';

const activityIcons = {
  WATCH: PlayCircle,
  DICTATION: Headphones,
  SHADOWING: Mic2,
} as const;

function ActivityCard({
  activity,
  onPress,
}: {
  activity: LessonActivityProgress;
  onPress: () => void;
}) {
  const { t } = useTranslation('mobile');
  const IconComponent = activityIcons[activity.activityType];
  const progress = activity.totalItems > 0 ? (activity.completedItems / activity.totalItems) * 100 : 0;
  const unavailable = !activity.enabled;
  return (
    <Card
      onPress={unavailable ? undefined : onPress}
      haptic={!unavailable}
      className={unavailable ? 'gap-3 opacity-60' : 'gap-3'}
      padding="lg"
    >
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-primary-subtle">
          <Icon icon={IconComponent} tone={unavailable ? 'muted' : 'primary'} size={22} />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row items-center gap-2">
            <Text variant="h3" className="shrink">{t(`lessons.activities.${activity.activityType}`)}</Text>
          </View>
          <Text variant="caption">{t(`lessons.activityDescriptions.${activity.activityType}`)}</Text>
        </View>
        {activity.status === 'COMPLETED' ? <Icon icon={CircleCheck} tone="success" size={22} /> : null}
      </View>
      <View className="gap-1.5">
        <ProgressBar value={progress} accessibilityLabel={t('lessons.progress')} tone={activity.status === 'COMPLETED' ? 'success' : 'primary'} />
        <Text variant="caption" numeric>
          {t('lessons.itemCount', { completed: activity.completedItems, total: activity.totalItems })}
        </Text>
      </View>
    </Card>
  );
}

export function LessonOverviewScreen() {
  const { t } = useTranslation('mobile');
  const params = useLocalSearchParams<{ lessonId: string; curriculumContext?: string | string[]; autoMode?: string | string[] }>();
  const lessonId = Array.isArray(params.lessonId) ? params.lessonId[0] : params.lessonId;
  const rawAutoMode = Array.isArray(params.autoMode) ? params.autoMode[0] : params.autoMode;
  const parsedContext = parseCurriculumContext(params.curriculumContext);
  const curriculumContext = parsedContext?.contentType === 'LESSON' ? parsedContext : undefined;
  const fallback = curriculumContext ? buildCurriculumPathRoute(curriculumContext.pathId) : APP_ROUTES.tabs.learn;
  const backLabel = t(curriculumContext ? 'settings.back' : 'lessons.backToLibrary');
  const client = useApiClient();
  const [reported, setReported] = useState<string[]>([]);
  const report = useMutation({
    mutationFn: ({ lesson, sentence }: { lesson: string; sentence: string }) =>
      client.request('/api/v1/lessons/' + lesson + '/sentences/' + sentence + '/report', { method: 'POST' }),
    onSuccess: (_, { sentence }) => setReported(current => [...current, sentence]),
  });
  const router = useRouter();
  const [upgradeOpen, setUpgradeOpen] = useState(true);
  const autoRedirectedRef = useRef(false);
  const lesson = useQuery({
    queryKey: queryKeys.lessons.detail(lessonId),
    queryFn: ({ signal }) => getLessonDetail(client, lessonId, signal),
    enabled: Boolean(lessonId),
  });
  const error = lesson.error instanceof ApiError ? lesson.error : null;

  const autoTarget = rawAutoMode === 'WATCH' && lesson.data
    ? (lesson.data.activities.find((activity) => activity.activityType === 'WATCH' && activity.enabled)
      ?? lesson.data.activities.find((activity) => activity.enabled))
    : undefined;

  useEffect(() => {
    if (!lesson.data || !autoTarget || autoRedirectedRef.current) return;
    autoRedirectedRef.current = true;
    router.replace(buildLessonActivityRoute({
      lessonId: lesson.data.id,
      activityId: autoTarget.id,
      curriculumContext,
    }));
  }, [autoTarget, curriculumContext, lesson.data, router]);

  if (lesson.isLoading || (rawAutoMode === 'WATCH' && lesson.data && autoTarget)) {
    return <Screen scroll={false} className="justify-center"><LoadingState label={t('lessons.loadingLesson')} /></Screen>;
  }
  if (lesson.isError || !lesson.data) {
    if (error?.kind === 'forbidden') {
      return (
        <Screen scroll={false} className="justify-center">
          <BackButton label={backLabel} fallbackHref={fallback} />
          <View className="flex-1" />
          <Card className="items-center gap-3 p-6">
            <Icon icon={Lock} tone="warning" size={28} />
            <Text variant="h2" className="text-center">{t('lessons.lockedTitle')}</Text>
            <Text className="text-center text-muted-foreground">{t('lessons.lockedMessage')}</Text>
          </Card>
          <View className="flex-1" />
          <UpgradePromptSheet
            open={upgradeOpen}
            onClose={() => {
              setUpgradeOpen(false);
              if (router.canGoBack()) router.back();
              else router.replace(fallback);
            }}
            error={error}
          />
        </Screen>
      );
    }
    return (
      <Screen scroll={false}>
        <BackButton label={backLabel} fallbackHref={fallback} />
        <ErrorState
          message={t('lessons.lessonLoadFailed')}
          correlationId={error?.correlationId}
          onRetry={lessonId && error?.kind !== 'notFound' ? () => void lesson.refetch() : undefined}
        />
      </Screen>
    );
  }

  const data = lesson.data;
  const overall = data.progress.status === 'COMPLETED' ? 100 : data.progress.totalPracticeActivities > 0
    ? (data.progress.completedActivities / data.progress.totalPracticeActivities) * 100
    : 0;
  const configuredType = curriculumContext?.config?.activityType;
  const activities = configuredType
    ? data.activities.filter((activity) => activity.activityType === configuredType)
    : data.activities;

  const openActivity = (activityId: string, activityType: LessonActivityType) => {
    const route = buildLessonActivityRoute({
      lessonId,
      activityId,
      curriculumContext: curriculumContext && (!configuredType || configuredType === activityType)
        ? curriculumContext
        : undefined,
    });
    if (curriculumContext) router.replace(route);
    else router.push(route);
  };

  return (
    <Screen contentClassName="gap-4">
      <BackButton label={backLabel} fallbackHref={fallback} />
      {curriculumContext ? <CurriculumStudyBanner context={curriculumContext} /> : null}
      <View className="gap-2">
        {!curriculumContext ? <Text variant="eyebrow">{t('lessons.overviewEyebrow')}</Text> : null}
        <Text variant="display" accessibilityRole="header">{data.title}</Text>
        {data.description ? <Text className="text-muted-foreground">{data.description}</Text> : null}
      </View>

      <View className="flex-row flex-wrap gap-2">
        <CefrBadge level={data.cefr} />
        <Badge tone="outline" label={t(`lessons.sources.${data.sourceType}`)} />
        {data.accent ? <Badge tone="outline" label={data.accent} /> : null}
        <Badge tone="outline" label={t('lessons.sentenceCount', { count: data.sentences.length })} />
      </View>

      <Card variant="subtle" className="gap-2">
        <View className="flex-row justify-between gap-2">
          <Text variant="h3">{t('lessons.overallProgress')}</Text>
          <Text numeric className="font-semibold">{Math.round(overall)}%</Text>
        </View>
        <ProgressBar value={overall} accessibilityLabel={t('lessons.overallProgress')} />
      </Card>

      <View className="gap-3">
        <Text variant="h2">{t('lessons.chooseActivity')}</Text>
        {activities.map((activity) => (
          <ActivityCard
            key={activity.id}
            activity={activity}
            onPress={() => openActivity(activity.id, activity.activityType)}
          />
        ))}
      </View>
      {data.sentences.length > 0 ? (
        <View className="gap-2">
          <Text variant="h2">{t('lessons.sentenceList')}</Text>
          {report.isError && <AlertBanner tone="error" message={t('personal.reportFailed')} />}
          {data.sentences.map((sentence) => {
            const isReported = reported.includes(sentence.id);
            const isReporting = report.isPending && report.variables?.sentence === sentence.id;
            return (
              <Card variant="subtle" key={sentence.id} className="flex-row items-center justify-between gap-3">
                <View className="min-w-0 flex-1 flex-row items-center gap-2">
                  <Text>{t('lessons.sentenceNumber', { number: sentence.position + 1 })}</Text>
                  {sentence.audioStartMs != null ? (
                    <Text variant="caption" numeric>{formatTimeMs(sentence.audioStartMs)}</Text>
                  ) : null}
                </View>
                {data.sourceType === 'YOUTUBE' && (
                  <Button
                    size="xs"
                    variant="ghost"
                    loading={isReporting}
                    disabled={report.isPending || isReported}
                    leftIcon={
                      <Icon
                        icon={isReported ? Check : Flag}
                        size={13}
                        tone={isReported ? 'success' : 'muted'}
                        accessible={false}
                      />
                    }
                    onPress={() => report.mutate({ lesson: data.id, sentence: sentence.id })}
                  >
                    {t(isReported ? 'personal.reported' : 'personal.report')}
                  </Button>
                )}
              </Card>
            );
          })}
        </View>
      ) : null}
    </Screen>
  );
}
