import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { ArrowRight, BookOpenText, CheckCircle2, CircleAlert, ClipboardCheck, Clock3, Layers, ListChecks, Lock, RefreshCw, Route, SpellCheck } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { buildCurriculumPathRoute, buildLessonRoute, type CurriculumContext } from '@/navigation/routes';
import { curriculumPath, type CurriculumItem, type PathDetail } from './curriculum-api';
import { readCurriculumStep } from './curriculum-launcher';
import { useCurriculumLauncher } from './use-curriculum-launcher';

const SYNC_WINDOW_MS = 10_000;
const contentIcons = {
  LESSON: BookOpenText,
  VOCABULARY_REVIEW: Layers,
  GRAMMAR_PRACTICE: SpellCheck,
  TOEIC_DRILL: ListChecks,
  TOEIC_TEST: ClipboardCheck,
};

function TargetLine({ target }: { target: Pick<CurriculumContext, 'contentType' | 'config'> }) {
  const { t } = useTranslation('mobile');
  const { config, contentType } = target;
  const parts = [
    config?.activityType
      ? t('curriculumStudy.assignedMode', { mode: t(`lessons.activities.${config.activityType}`) })
      : t(`curriculum.types.${contentType}`),
    config?.sentenceIds?.length ? t('curriculum.targets.sentences', { count: config.sentenceIds.length }) : null,
    config?.entryIds?.length ? t('curriculum.targets.entries', { count: config.entryIds.length }) : null,
    config?.subtopicIds?.length ? t('curriculum.targets.subtopics', { count: config.subtopicIds.length }) : null,
    config?.parts?.length ? t('curriculum.targets.parts', { parts: config.parts.join(', ') }) : null,
    config?.questionCount ? t(contentType === 'TOEIC_DRILL' || contentType === 'TOEIC_TEST'
      ? 'curriculum.targets.minimumQuestions' : 'curriculum.targets.questions', { count: config.questionCount }) : null,
  ].filter(Boolean);
  return <Text variant="caption" numeric>{parts.join(' · ')}</Text>;
}

export function CurriculumStudyBanner({ context }: { context: CurriculumContext }) {
  const { t } = useTranslation('mobile');
  // The launcher already fetched the path. Read its position without another request mid-session.
  const path = useQueryClient().getQueryData<PathDetail>(queryKeys.curriculum.path(context.pathId));
  const section = path?.sections.find(entry => entry.items.some(item => item.id === context.itemId));
  const current = section?.items.find(item => item.id === context.itemId);
  const required = useMemo(() => current?.required
    ? path?.sections.flatMap(entry => entry.items).filter(item => item.required) : undefined, [current, path]);
  const position = required && current ? required.indexOf(current) + 1 : 0;
  const label = context.practiceOnly ? t('curriculumStudy.extra')
    : current?.required === false ? t('curriculum.optional')
    : position && required ? t('curriculumStudy.position', { index: position, total: required.length }) : null;
  return (
    <View className="flex-row items-start gap-2 border-l-2 border-primary py-1 pl-3">
      <Icon icon={Route} size="inline" tone="primary" />
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="caption" numeric className="font-semibold text-foreground">
          {[section?.title || context.sectionTitle || t('curriculum.title'), label].filter(Boolean).join(' · ')}
        </Text>
        <TargetLine target={context} />
        {context.practiceOnly ? <Text variant="caption">{t('curriculumStudy.extraHint')}</Text> : null}
      </View>
    </View>
  );
}

type StepProps = {
  context: CurriculumContext;
  matchesOutcome?: (path: PathDetail) => boolean;
};

function NextPreview({ item, sectionTitle }: { item: CurriculumItem; sectionTitle: string }) {
  const { t } = useTranslation('mobile');
  const reduced = useReducedMotion();
  return (
    <Animated.View entering={!reduced && typeof FadeIn?.duration === 'function' ? FadeIn.duration(160) : undefined}
      className="flex-row items-start gap-3 py-1">
      <View className="h-10 w-10 items-center justify-center rounded-md bg-primary-subtle">
        <Icon icon={contentIcons[item.contentType]} tone="primary" />
      </View>
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="eyebrow">
          {[item.required ? t('curriculumStudy.upNext') : t('curriculum.optional'), sectionTitle].filter(Boolean).join(' · ')}
        </Text>
        <Text variant="h3" accessibilityRole="header">{item.contentTitle || t(`curriculum.types.${item.contentType}`)}</Text>
        {item.contentTitle || Object.keys(item.config).length > 0 ? <TargetLine target={item} /> : null}
      </View>
    </Animated.View>
  );
}

export function CurriculumNextStepBar(props: StepProps) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const focused = useIsFocused();
  const { context } = props;
  // Stop observers and the polling window while a different screen owns focus. On return,
  // even a second item on the same path must wait for its own post-submission Core read.
  if (!focused) return null;
  if (context.practiceOnly) return (
    <View className="gap-2 border-t border-border pt-3">
      <Text variant="caption" accessibilityLiveRegion="polite">{t('curriculumStudy.extraHint')}</Text>
      <Button variant="outline" onPress={() => router.dismissTo(buildCurriculumPathRoute(context.pathId))}>
        {t('curriculum.returnToPath')}
      </Button>
    </View>
  );
  return <FocusedStep key={context.pathId + ':' + context.itemId} {...props} />;
}

function FocusedStep({ context, matchesOutcome }: StepProps) {
  const { t } = useTranslation('mobile');
  const client = useApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const launcher = useCurriculumLauncher();
  const [checkCycle, setCheckCycle] = useState(0);
  const [checking, setChecking] = useState(true);
  const [rechecking, setRechecking] = useState(false);
  const path = useQuery({
    ...curriculumPath(client, context.pathId),
    refetchOnMount: 'always',
    staleTime: 0,
    retry: false,
    refetchInterval: query => {
      if (!checking || query.state.error || !query.state.data) return false;
      const { state } = readCurriculumStep(query.state.data, context, matchesOutcome);
      return state === 'waiting' || state === 'unlocking' ? 1_000 : false;
    },
  });
  const step = path.isFetchedAfterMount && !path.isError && !rechecking && path.data
    ? readCurriculumStep(path.data, context, matchesOutcome) : undefined;
  const confirmed = step?.state === 'finished' || step?.state === 'next' || step?.state === 'unlocking';
  const next = step?.state === 'next' ? step.next : undefined;
  const failed = path.isError && !rechecking;
  const locked = step?.state === 'locked' || (failed && path.error instanceof ApiError && path.error.kind === 'forbidden');
  const unavailable = step?.state === 'unavailable' || step?.state === 'mismatch' || step?.state === 'extra';
  const delayed = !checking && !confirmed && !unavailable && !locked;
  const canRetry = !locked && (failed || delayed || (step?.state === 'unlocking' && !checking));
  const wholeLesson = step?.state === 'waiting' && context.contentType === 'LESSON'
    && !context.config?.activityType && !context.config?.sentenceIds?.length ? step.current : undefined;
  const forbidden = launcher.error instanceof ApiError && launcher.error.kind === 'forbidden' ? launcher.error : null;
  const invalidated = useRef<'initial' | 'confirmed' | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setChecking(false), SYNC_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [checkCycle]);

  useEffect(() => {
    // Refresh the list promptly and again when projection catches up, not on each poll.
    if (invalidated.current === 'confirmed' || (invalidated.current === 'initial' && !confirmed)) return;
    invalidated.current = confirmed ? 'confirmed' : 'initial';
    void cache.invalidateQueries({ queryKey: queryKeys.curriculum.paths(), exact: true });
    for (const key of [queryKeys.curriculum.continueLearning(), queryKeys.gamification.all(), queryKeys.analytics.all()]) {
      void cache.invalidateQueries({ queryKey: key });
    }
  }, [cache, confirmed]);

  const retry = () => {
    if (rechecking || path.isFetching) return;
    setChecking(true);
    setCheckCycle(cycle => cycle + 1);
    setRechecking(true);
    void path.refetch({ cancelRefetch: false }).finally(() => setRechecking(false));
  };
  const returnToPath = () => {
    launcher.reset();
    router.dismissTo(buildCurriculumPathRoute(context.pathId));
  };
  const status = locked ? t('curriculum.locked')
    : failed ? t('curriculum.loadFailed')
    : step?.state === 'extra' ? t('curriculumStudy.extraHint')
    : step?.state === 'mismatch' ? t('curriculumStudy.mismatch')
    : step?.state === 'unavailable' ? t('curriculum.unavailable')
    : step?.state === 'finished' ? t('curriculum.pathCompleted')
    : step?.state === 'unlocking' ? t(checking ? 'curriculumStudy.unlocking' : 'curriculumStudy.unlockDelayed')
    : confirmed ? t('curriculum.completed')
    : wholeLesson ? t('curriculumStudy.wholeLesson')
    : delayed ? t('curriculum.notCompleted') : t('curriculum.updating');

  return (
    <View className="gap-2 border-t border-border pt-3">
      <View className="flex-row items-center gap-2">
        {step?.state === 'finished' ? <Mascot mood="celebrate" size="sm" /> : (
          <Icon icon={locked ? Lock : failed ? CircleAlert : confirmed ? CheckCircle2 : Clock3}
            size="inline" tone={locked ? 'warning' : failed ? 'destructive' : confirmed ? 'success' : 'muted'} />
        )}
        <Text variant={step?.state === 'finished' ? 'h3' : 'caption'} accessibilityLiveRegion="polite"
          className="min-w-0 flex-1 font-semibold text-foreground">{status}</Text>
      </View>
      {next ? <NextPreview item={next.item} sectionTitle={next.sectionTitle} /> : null}
      {launcher.error && next && !forbidden ? (
        <Text variant="caption" accessibilityRole="alert" className="text-destructive">{t('curriculum.launchFailed')}</Text>
      ) : null}
      {next ? (
        <Button loading={launcher.pending} rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" size="inline" />}
          onPress={() => void launcher.launch({ pathId: context.pathId, itemId: next.item.id, requireSuggested: true }, 'replace')}>
          {t('curriculum.next')}
        </Button>
      ) : null}
      {wholeLesson ? (
        <Button variant="soft" onPress={() => router.replace(buildLessonRoute({
          lessonId: wholeLesson.contentReferenceId, curriculumContext: context,
        }))}>{t('curriculumStudy.lessonActivities')}</Button>
      ) : null}
      {canRetry ? (
        <Button variant="soft" onPress={retry} loading={path.isFetching}
          leftIcon={<Icon icon={RefreshCw} tone="primary" size="inline" />}>{t('curriculum.recheck')}</Button>
      ) : null}
      <Button variant={next || wholeLesson || canRetry ? 'ghost' : 'outline'} onPress={returnToPath}>
        {t('curriculum.returnToPath')}
      </Button>
      <UpgradePromptSheet open={Boolean(forbidden)} onClose={launcher.reset} error={forbidden} />
    </View>
  );
}
