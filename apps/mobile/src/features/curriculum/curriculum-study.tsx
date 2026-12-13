import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { buildCurriculumPathRoute, type CurriculumContext } from '@/navigation/routes';
import { curriculumPath, type PathDetail } from './curriculum-api';
import { nextItemInPath } from './curriculum-launcher';
import { useCurriculumLauncher } from './use-curriculum-launcher';

const SYNC_WINDOW_MS = 10_000;

export function CurriculumStudyBanner({ context }: { context: CurriculumContext }) {
  const { t } = useTranslation('mobile');
  const config = context.config;
  const targets = [
    config?.activityType && t(`lessons.activities.${config.activityType}`),
    config?.sentenceIds?.length ? t('curriculum.targets.sentences', { count: config.sentenceIds.length }) : null,
    config?.entryIds?.length ? t('curriculum.targets.entries', { count: config.entryIds.length }) : null,
    config?.subtopicIds?.length ? t('curriculum.targets.subtopics', { count: config.subtopicIds.length }) : null,
    config?.parts?.length ? t('curriculum.targets.parts', { parts: config.parts.join(', ') }) : null,
    config?.questionCount ? t(context.contentType === 'TOEIC_DRILL'
      ? 'curriculum.targets.minimumQuestions' : 'curriculum.targets.questions', { count: config.questionCount }) : null,
  ].filter(Boolean);
  return (
    <View className="gap-0.5 rounded-lg bg-primary-subtle px-3 py-2">
      <Text variant="caption" className="font-semibold text-primary-subtle-foreground">
        {context.sectionTitle || t('curriculum.title')}
      </Text>
      {targets.length ? <Text variant="micro" className="text-primary-subtle-foreground">{targets.join(' · ')}</Text> : null}
    </View>
  );
}

export function CurriculumNextStepBar({ context, matchesOutcome }: {
  context: CurriculumContext;
  matchesOutcome?: (path: PathDetail) => boolean;
}) {
  const { t } = useTranslation('mobile');
  const client = useApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const launcher = useCurriculumLauncher();
  const [checkCycle, setCheckCycle] = useState(0);
  const [checking, setChecking] = useState(true);
  const path = useQuery({
    ...curriculumPath(client, context.pathId),
    refetchOnMount: 'always',
    retry: false,
    refetchInterval: query => {
      const detail = query.state.data;
      if (!checking || query.state.error || detail?.locked) return false;
      const current = detail?.sections.flatMap(section => section.items).find(item => item.id === context.itemId);
      return current?.progressStatus === 'COMPLETED' ? false : 1_000;
    },
  });
  const item = path.data?.sections.flatMap(section => section.items).find(entry => entry.id === context.itemId);
  const confirmed = path.isFetchedAfterMount && !path.isError && Boolean(path.data && path.data.id === context.pathId && !path.data.locked
    && item?.contentType === context.contentType && item.progressStatus === 'COMPLETED'
    && (!matchesOutcome || matchesOutcome(path.data)));
  const next = confirmed && path.data ? nextItemInPath(path.data) : undefined;
  const returnToPath = () => router.dismissTo(buildCurriculumPathRoute(context.pathId));

  useEffect(() => {
    const timer = setTimeout(() => setChecking(false), SYNC_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [checkCycle]);

  useEffect(() => {
    // Refresh the consumers again after projection catches up, including on slower Core instances.
    const keys = [
      queryKeys.curriculum.continueLearning(),
      queryKeys.gamification.all(), queryKeys.analytics.all(),
    ];
    // The detail query already owns polling. A prefix invalidation would cancel it on every transition.
    void cache.invalidateQueries({ queryKey: queryKeys.curriculum.paths(), exact: true });
    for (const key of keys) void cache.invalidateQueries({ queryKey: key });
  }, [cache, confirmed]);

  const retry = () => {
    setChecking(true);
    setCheckCycle(cycle => cycle + 1);
    void path.refetch();
  };
  const forbidden = launcher.error instanceof ApiError && launcher.error.kind === 'forbidden' ? launcher.error : null;
  return (
    <View className="gap-2 rounded-lg border border-border bg-surface px-3 py-3">
      {path.isError ? <ErrorState message={t('curriculum.loadFailed')} onRetry={retry} /> : (
        <Text variant="caption" accessibilityLiveRegion="polite">
          {path.data?.locked ? t('curriculum.locked')
            : confirmed ? t(path.data?.enrollmentStatus === 'COMPLETED' ? 'curriculum.pathCompleted' : 'curriculum.completed')
            : checking ? t('curriculum.updating') : t('curriculum.notCompleted')}
        </Text>
      )}
      {!checking && !confirmed && !path.isError && !path.data?.locked ? (
        <Button variant="soft" size="sm" loading={path.isFetching} onPress={retry}>
          {t('curriculum.recheck')}
        </Button>
      ) : null}
      {launcher.error && !forbidden ? <Text variant="caption" className="text-destructive">{t('curriculum.launchFailed')}</Text> : null}
      {next && next.contentTitle ? <Text className="font-semibold">{next.contentTitle}</Text> : null}
      {next ? <Button size="sm" loading={launcher.pending}
        onPress={() => void launcher.launch({ pathId: context.pathId, itemId: next.id }, 'replace')}>
        {t('curriculum.next')}
      </Button> : null}
      <Button size="sm" variant="outline" onPress={returnToPath}>{t('curriculum.returnToPath')}</Button>
      <UpgradePromptSheet open={Boolean(forbidden)} onClose={launcher.reset} error={forbidden} />
    </View>
  );
}
