import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, BookOpen, Lock, MessageCircleQuestion } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SectionList, View } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SectionHeader } from '@/components/ui/section-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useHeaderStudyTools } from '@/features/chat/tutor-launcher';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { APP_ROUTES, buildCurriculumPathRoute, parseVocabularyId } from '@/navigation/routes';
import { spacing } from '@/theme';
import { curriculumContinue, curriculumPath, curriculumPaths, enrollInPath, type PathDetail, type PathSummary } from './curriculum-api';
import { canLaunchCurriculumItem, nextStepInPath, type CurriculumLaunchTarget } from './curriculum-launcher';
import { CatalogRow, CurriculumProgress, PathHeading } from './curriculum-overview';
import { CurriculumNode, nodeState, pathStages, StageHeader } from './curriculum-timeline';
import { useCurriculumLauncher } from './use-curriculum-launcher';

export { CurriculumCover, CurriculumProgress } from './curriculum-overview';

const listStyle = { paddingBottom: spacing.lg, flexGrow: 1 };

function catalogSections(paths: PathSummary[], resumeId?: string) {
  const active: PathSummary[] = [];
  const explore: PathSummary[] = [];
  const completed: PathSummary[] = [];
  for (const path of paths) {
    if (path.enrollmentStatus === 'COMPLETED') completed.push(path);
    else if (path.enrollmentStatus !== 'ACTIVE') explore.push(path);
    else if (!path.locked && path.id === resumeId) active.unshift(path);
    else active.push(path);
  }
  return [
    { key: 'activePaths' as const, data: active },
    { key: 'explore' as const, data: explore },
    { key: 'finishedPaths' as const, data: completed },
  ].filter(group => group.data.length);
}

function ReadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation(['mobile', 'common']);
  return <AlertBanner tone="warning" message={t('curriculum.refreshFailed')}
    actionLabel={t('common:actions.retry')} onAction={onRetry} />;
}

export function CurriculumListScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const tools = useHeaderStudyTools();
  const paths = useQuery(curriculumPaths(client));
  const hasActive = paths.data?.some(path => !path.locked && path.enrollmentStatus === 'ACTIVE') ?? false;
  const continuation = useQuery({ ...curriculumContinue(client), enabled: hasActive });
  const resume = hasActive && continuation.data?.hasNext ? continuation.data : undefined;
  const sections = useMemo(() => catalogSections(paths.data ?? [], resume?.pathId), [paths.data, resume?.pathId]);
  const { launch, pending, error, reset } = useCurriculumLauncher();
  const { getFeature } = useEntitlements();
  const [refreshing, setRefreshing] = useState(false);
  const open = useCallback((id: string) => router.push(buildCurriculumPathRoute(id)), [router]);
  const start = useCallback((target: CurriculumLaunchTarget) => {
    void launch({ ...target, requireSuggested: true });
  }, [launch]);
  const forbidden = error instanceof ApiError && error.kind === 'forbidden' ? error : null;
  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([paths.refetch(), hasActive && continuation.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <Screen scroll={false} contentWidth="reading">
      <View className="flex-row flex-wrap items-center justify-between">
        <BackButton label={t('curriculum.back')} fallbackHref={APP_ROUTES.tabs.learn} />
        {tools ? (
          <View className="ml-auto flex-row">
            <IconButton accessibilityLabel={t('studyTools.lookup')} onPress={tools.onLookup}
              icon={<Icon icon={BookOpen} tone="primary" />} />
            <IconButton accessibilityLabel={t('chat.askAi')} onPress={tools.onAsk}
              icon={<Icon icon={MessageCircleQuestion} tone="primary" />} />
          </View>
        ) : null}
      </View>
      <SectionList
        sections={sections}
        keyExtractor={path => path.id}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={listStyle}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={(
          <View className="gap-3 pt-2">
            <ScreenHeader title={t('curriculum.title')}
              description={paths.data?.length && !hasActive ? t('curriculum.description') : undefined} />
            {paths.isRefetchError || (hasActive && continuation.isError) ? <ReadError onRetry={refresh} /> : null}
            {error && !forbidden ? <AlertBanner tone="error" message={t('curriculum.launchFailed')} /> : null}
          </View>
        )}
        ListEmptyComponent={(
          <View className="mt-4 gap-3">
            {paths.isPaused || paths.isError ? <ErrorState message={t('curriculum.loadFailed')} onRetry={refresh} />
              : paths.isPending ? <><Skeleton className="h-36 w-full" /><Skeleton className="h-24 w-full" /></>
              : <EmptyState title={t('curriculum.empty')} message={t('curriculum.emptyHint')}
                action={<Button variant="outline" onPress={() => router.replace(APP_ROUTES.tabs.learn)}>{t('tabs.learn')}</Button>} />}
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <View className="mb-2 mt-5"><SectionHeader title={t(`curriculum.${section.key}`)} /></View>
        )}
        renderItem={({ item, section, index }) => (
          <CatalogRow path={item} first={index === 0} last={index === section.data.length - 1}
            resume={!item.locked && item.enrollmentStatus === 'ACTIVE' && resume?.pathId === item.id ? resume : undefined}
            pending={pending} onOpen={open} onContinue={start} />
        )}
      />
      {forbidden ? <UpgradePromptSheet open onClose={reset} error={forbidden}
        featureAccess={getFeature(forbidden.featureKey ?? '')} /> : null}
    </Screen>
  );
}

function PathIntro({ path, stages }: { path: PathDetail; stages: number }) {
  const { t } = useTranslation('mobile');
  const [showAll, setShowAll] = useState(false);
  const description = path.description?.trim();
  const collapsible = Boolean(description && (description.length > 130 || description.includes('\n')));
  return (
    <>
      <PathHeading path={path} variant="detail" />
      {path.enrollmentStatus ? (
        <CurriculumProgress completed={path.completedRequiredItems} total={path.totalRequiredItems} />
      ) : stages > 0 ? (
        <Text className="text-sm text-muted-foreground">{[
          t('curriculum.stageCount', { count: stages }),
          path.totalRequiredItems > 0 ? t('curriculum.requiredCount', { count: path.totalRequiredItems }) : null,
        ].filter(Boolean).join(' · ')}</Text>
      ) : null}
      {description ? (
        <View>
          <Text className="text-sm text-muted-foreground" numberOfLines={collapsible && !showAll ? 2 : undefined}>
            {description}
          </Text>
          {collapsible ? (
            <Button variant="ghost" className="self-start px-0" labelClassName="text-primary"
              accessibilityState={{ expanded: showAll }} onPress={() => setShowAll(value => !value)}>
              {t(showAll ? 'curriculum.showLess' : 'curriculum.readMore')}
            </Button>
          ) : null}
        </View>
      ) : null}
    </>
  );
}

function PathContent({ pathId }: { pathId: string }) {
  const { t } = useTranslation(['mobile', 'common']);
  const client = useApiClient();
  const cache = useQueryClient();
  const { getFeature } = useEntitlements();
  const launcher = useCurriculumLauncher();
  const { launch } = launcher;
  const [accessOpen, setAccessOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);
  const joining = useRef(false);
  const path = useQuery(curriculumPath(client, pathId));
  const enroll = useMutation({
    mutationFn: async () => {
      const detail = await enrollInPath(client, pathId);
      if (detail.id !== pathId || !detail.enrollmentStatus) throw new ApiError({ kind: 'conflict' });
      return detail;
    },
    onSuccess: async detail => {
      // A GET started before joining must not replace the enrollment response.
      const key = queryKeys.curriculum.path(pathId);
      await cache.cancelQueries({ queryKey: key, exact: true });
      cache.setQueryData(key, detail);
      setConfirming(false);
      setExpanded({});
      void cache.invalidateQueries({ queryKey: queryKeys.curriculum.paths(), exact: true });
      void cache.invalidateQueries({ queryKey: queryKeys.curriculum.continueLearning() });
    },
    onSettled: () => { joining.current = false; },
  });
  const join = () => {
    if (joining.current || launcher.pending) return;
    joining.current = true;
    enroll.mutate();
  };
  const refresh = async () => {
    if (joining.current || launcher.pending) return;
    setRefreshing(true);
    try {
      await path.refetch();
    } finally {
      setRefreshing(false);
    }
  };
  const launchItem = useCallback((itemId: string) => {
    void launch({ pathId, itemId });
  }, [pathId, launch]);

  const data = path.data;
  const next = useMemo(() => data && nextStepInPath(data), [data]);
  const stages = useMemo(() => data ? pathStages(data, next?.item.id, expanded) : [], [data, next, expanded]);
  if (!data) {
    return path.isPending && !path.isPaused ? <Skeleton className="h-48 w-full" />
      : <ErrorState message={t('curriculum.loadFailed')} onRetry={refresh} />;
  }
  if (data.id !== pathId || (path.error instanceof ApiError && ['notFound', 'forbidden', 'unauthorized'].includes(path.error.kind))) {
    return <ErrorState message={t('curriculum.unavailable')} onRetry={refresh} />;
  }

  const issue = enroll.error ?? launcher.error;
  const forbidden = issue instanceof ApiError && issue.kind === 'forbidden' ? issue : null;
  const completed = data.enrollmentStatus === 'COMPLETED';
  const needsInitialProgress = data.enrollmentStatus === 'ACTIVE' && !next && data.sections.some(section =>
    section.items.some(item => item.progressStatus === 'LOCKED'));
  const hasExtra = completed && data.sections.some(section => section.items.some(item => canLaunchCurriculumItem(data, item)));
  const failedId = launcher.errorItemId;
  const canRetry = failedId && !(launcher.error instanceof ApiError && launcher.error.kind === 'conflict')
    && data.sections.some(section => section.items.some(item => item.id === failedId && canLaunchCurriculumItem(data, item)));

  return (
    <>
      <SectionList
        sections={stages}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        keyExtractor={item => item.id}
        contentContainerStyle={listStyle}
        refreshing={refreshing}
        onRefresh={refresh}
        ListHeaderComponent={(
          <View className="mb-5 mt-2 gap-3">
            <PathIntro path={data} stages={stages.length} />
            {path.isRefetchError && !launcher.error ? <ReadError onRetry={refresh} /> : null}
            {data.locked ? (
              <>
                <Text className="text-sm text-muted-foreground">{t('curriculum.accessHint')}</Text>
                <Button variant="outline" leftIcon={<Icon icon={Lock} />} onPress={() => setAccessOpen(true)}>
                  {t('curriculum.checkAccess')}
                </Button>
              </>
            ) : !stages.length ? (
              <EmptyState title={t('curriculum.emptyPath')} message={t('curriculum.emptyHint')} />
            ) : !data.enrollmentStatus ? (
              confirming ? (
                <View className="gap-2 rounded-lg bg-primary-subtle p-3">
                  <Text className="font-semibold text-primary-subtle-foreground" accessibilityLiveRegion="polite">
                    {t('curriculum.confirmHint', { name: data.name })}
                  </Text>
                  <Button loading={enroll.isPending} onPress={join}>{t('curriculum.confirmJoin')}</Button>
                  <Button disabled={enroll.isPending} variant="ghost" onPress={() => { enroll.reset(); setConfirming(false); }}>
                    {t('common:actions.cancel')}
                  </Button>
                </View>
              ) : (
                <>
                  <Text className="text-sm text-muted-foreground">{t('curriculum.previewHint')}</Text>
                  <Button onPress={() => setConfirming(true)}>{t('curriculum.enroll')}</Button>
                </>
              )
            ) : needsInitialProgress ? (
              <Button loading={enroll.isPending} onPress={join}>{t('curriculum.start')}</Button>
            ) : next ? (
              <View className="gap-2 rounded-lg bg-primary-subtle p-3.5">
                <Text variant="caption" className="text-primary-subtle-foreground">{next.sectionTitle}</Text>
                <Text variant="h3" className="text-primary-subtle-foreground">
                  {next.item.contentTitle || t(`curriculum.types.${next.item.contentType}`)}
                </Text>
                <Button disabled={launcher.pending || enroll.isPending} loading={launcher.pendingItemId === next.item.id}
                  rightIcon={<Icon icon={ArrowRight} tone="primaryForeground" />}
                  onPress={() => void launch({ pathId, itemId: next.item.id, requireSuggested: true })}>
                  {t('curriculum.continue')}
                </Button>
              </View>
            ) : completed ? (
              <Text className="text-sm text-success">{t(hasExtra ? 'curriculum.practiceHint' : 'curriculum.pathCompleted')}</Text>
            ) : null}
            {enroll.error && !forbidden ? <AlertBanner tone="error" message={t('curriculum.enrollFailed')} /> : null}
            {stages.length ? <SectionHeader title={t('curriculum.outline')} /> : null}
          </View>
        )}
        renderSectionHeader={({ section }) => (
          <StageHeader stage={section} enrolled={Boolean(data.enrollmentStatus)}
            onToggle={key => setExpanded(old => ({ ...old, [key]: !section.open }))} />
        )}
        renderItem={({ item, index, section }) => (
          <CurriculumNode item={item} state={nodeState(data, item)} current={next?.item.id === item.id}
            first={index === 0} last={index === section.data.length - 1}
            busy={launcher.pendingItemId === item.id ? 'launching' : launcher.pending || enroll.isPending ? 'blocked' : 'idle'}
            onLaunch={launchItem} />
        )}
      />
      {/* Keep recovery visible even when the failed row was removed or scrolled off-screen. */}
      {launcher.error && !forbidden ? (
        <AlertBanner tone="error" className="mb-2" message={t('curriculum.launchFailed')}
          actionLabel={canRetry ? t('common:actions.retry') : t('curriculum.recheck')}
          onAction={() => {
            if (canRetry) void launch({ pathId, itemId: failedId, requireSuggested: next?.item.id === failedId });
            else { launcher.reset(); void refresh(); }
          }} />
      ) : null}
      <UpgradePromptSheet open={accessOpen || Boolean(forbidden)} featureLabel={data.name}
        error={forbidden ?? (data.locked ? new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED' }) : null)}
        featureAccess={getFeature(forbidden?.featureKey ?? data.requiredFeatureKey ?? '')}
        onClose={() => { setAccessOpen(false); enroll.reset(); launcher.reset(); }} />
    </>
  );
}

export function CurriculumPathScreen() {
  const { t } = useTranslation('mobile');
  const params = useLocalSearchParams<{ pathId: string }>();
  const pathId = parseVocabularyId(params.pathId);
  return (
    <Screen scroll={false} contentWidth="reading">
      <BackButton label={t('curriculum.back')} fallbackHref={APP_ROUTES.curriculum} />
      {pathId ? <PathContent key={pathId} pathId={pathId} /> : <ErrorState message={t('curriculum.unavailable')} />}
    </Screen>
  );
}
