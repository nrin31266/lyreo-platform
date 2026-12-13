import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, BookOpen, Check, ChevronRight, ClipboardCheck, Layers, ListChecks, Lock, SpellCheck } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, SectionList, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { CefrBadge } from '@/components/study/study-badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { ProgressBar } from '@/components/ui/progress-bar';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { APP_ROUTES, buildCurriculumPathRoute, parseVocabularyId } from '@/navigation/routes';
import { curriculumPath, curriculumPaths, enrollInPath, type CurriculumItem } from './curriculum-api';
import { canStartCurriculumItem, nextItemInPath } from './curriculum-launcher';
import { useCurriculumLauncher } from './use-curriculum-launcher';

export function CurriculumCover({ pathId, coverUrl, compact }: { pathId: string; coverUrl: string | null; compact?: boolean }) {
  const expected = `/api/v1/curriculum/paths/${encodeURIComponent(pathId)}/cover`;
  if (coverUrl !== expected) return null;
  return <AuthImage uri={`${getMobileEnv().coreApiUrl}${expected}`} compactFallback={compact}
    className={compact ? 'h-20 w-20 shrink-0 overflow-hidden rounded-md' : 'aspect-[3/1] w-full overflow-hidden rounded-lg'}
    cacheKey={expected} fallbackVariant="cover" />;
}

export function CurriculumProgress({ completed, total }: { completed: number; total: number }) {
  const { t } = useTranslation('mobile');
  if (total <= 0) return null;
  const label = t('curriculum.progress', { completed, total });
  return (
    <View className="gap-1.5">
      <Text variant="caption" numeric>{label}</Text>
      <ProgressBar className="h-1.5" value={100 * completed / total}
        tone={completed >= total ? 'success' : 'primary'} accessibilityLabel={label} />
    </View>
  );
}

export function CurriculumListScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const paths = useQuery(curriculumPaths(client));
  const rows = useMemo(() => {
    const published = paths.data ?? [];
    // Keep Core ordering within each group so an enrolled path is always within reach.
    return [...published.filter(path => !path.locked && path.enrollmentStatus === 'ACTIVE'),
      ...published.filter(path => path.locked || path.enrollmentStatus !== 'ACTIVE')];
  }, [paths.data]);

  return (
    <Screen scroll={false}>
      <BackButton label={t('tabs.learn')} fallbackHref={APP_ROUTES.tabs.learn} />
      <FlatList
        data={rows}
        keyExtractor={path => path.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={(
          <View className="mb-4 mt-2">
            <ScreenHeader title={t('curriculum.title')} description={t('curriculum.description')} />
          </View>
        )}
        ListEmptyComponent={paths.isPending ? <Skeleton className="h-36 w-full" /> : paths.isError
          ? <ErrorState message={t('curriculum.loadFailed')} onRetry={() => void paths.refetch()} />
          : <EmptyState title={t('curriculum.empty')} />}
        renderItem={({ item: path }) => (
          <Card className="mb-3 gap-3" onPress={() => router.push(buildCurriculumPathRoute(path.id))}>
            <View className="flex-row items-center gap-3">
              <CurriculumCover pathId={path.id} coverUrl={path.coverUrl} compact />
              <View className="min-w-0 flex-1 gap-1.5">
                <View className="flex-row flex-wrap items-center gap-2">
                  <CefrBadge level={path.level} />
                  {path.locked ? <Text variant="caption">{t('curriculum.locked')}</Text>
                    : path.enrollmentStatus ? <Text variant="caption" className="font-semibold">
                      {t(`curriculum.enrollment.${path.enrollmentStatus}`)}
                    </Text> : null}
                </View>
                <Text className="font-semibold">{path.name}</Text>
                {path.description ? <Text variant="caption" numberOfLines={2}>{path.description}</Text> : null}
              </View>
              <Icon icon={path.locked ? Lock : ChevronRight} tone={path.locked ? 'muted' : 'primary'} />
            </View>
            {path.enrollmentStatus ? <CurriculumProgress completed={path.completedRequiredItems} total={path.requiredItems} /> : null}
          </Card>
        )}
      />
    </Screen>
  );
}

const typeIcons = {
  LESSON: BookOpen,
  VOCABULARY_REVIEW: Layers,
  GRAMMAR_PRACTICE: SpellCheck,
  TOEIC_DRILL: ListChecks,
  TOEIC_TEST: ClipboardCheck,
};

function CurriculumNode({ item, current, enabled, onPress }: {
  item: CurriculumItem; current: boolean; enabled: boolean; onPress: () => void;
}) {
  const { t } = useTranslation('mobile');
  const status = item.progressStatus;
  const done = status === 'COMPLETED';
  const locked = status === 'LOCKED';
  const type = t(`curriculum.types.${item.contentType}`);
  const target = item.config.activityType ? t(`lessons.activities.${item.config.activityType}`) : type;
  const details = [
    item.contentTitle ? target : null,
    t(item.required ? 'curriculum.required' : 'curriculum.optional'),
    t(`curriculum.itemStatus.${status}`),
  ].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !enabled, selected: current }}
      disabled={!enabled}
      onPress={onPress}
      className={cn('min-h-16 flex-row items-center gap-3 border-b border-border/60 px-2 py-3',
        !item.required && 'ml-5', current && 'rounded-md border-b-0 bg-primary-subtle',
        enabled && 'active:bg-muted')}
    >
      <Icon icon={done ? Check : locked ? Lock : typeIcons[item.contentType]}
        tone={done ? 'success' : current ? 'primary' : 'muted'} />
      <View className="min-w-0 flex-1 gap-1">
        <Text className={cn('font-semibold', locked && 'text-muted-foreground',
          current && 'text-primary-subtle-foreground')}>{item.contentTitle || target}</Text>
        <Text variant="caption" className={current ? 'text-primary-subtle-foreground' : undefined}>{details}</Text>
      </View>
      {enabled ? <Icon icon={current ? ArrowRight : ChevronRight} tone="primary" /> : null}
    </Pressable>
  );
}

export function CurriculumPathScreen() {
  const { t } = useTranslation('mobile');
  const params = useLocalSearchParams<{ pathId: string }>();
  const pathId = parseVocabularyId(params.pathId) ?? '';
  const client = useApiClient();
  const cache = useQueryClient();
  const [accessOpen, setAccessOpen] = useState(false);
  const { getFeature } = useEntitlements();
  const launcher = useCurriculumLauncher();
  const path = useQuery({ ...curriculumPath(client, pathId), enabled: Boolean(pathId) });
  const enroll = useMutation({
    mutationFn: () => enrollInPath(client, pathId),
    onSuccess: async detail => {
      cache.setQueryData(queryKeys.curriculum.path(pathId), detail);
      await Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.curriculum.paths(), exact: true }),
        cache.invalidateQueries({ queryKey: queryKeys.curriculum.continueLearning() }),
      ]);
    },
  });
  const issue = enroll.error ?? launcher.error;
  const forbidden = issue instanceof ApiError && issue.kind === 'forbidden' ? issue : null;
  const data = path.data;
  const next = useMemo(() => data && nextItemInPath(data), [data]);
  const sections = useMemo(() => data?.sections.map(section => ({
    key: section.id,
    title: section.title,
    data: section.items,
    completed: section.items.filter(item => item.required && item.progressStatus === 'COMPLETED').length,
    required: section.items.filter(item => item.required).length,
  })) ?? [], [data]);
  const active = !data?.locked && data?.enrollmentStatus === 'ACTIVE';
  const needsInitialProgress = active && !next && data.sections.some(section =>
    section.items.some(item => item.progressStatus === 'LOCKED'));

  return (
    <Screen scroll={false}>
      <BackButton label={t('curriculum.title')} fallbackHref={APP_ROUTES.curriculum} />
      {!pathId ? <ErrorState message={t('curriculum.unavailable')} />
        : path.isPending ? <Skeleton className="h-48 w-full" />
        : path.isError || !data ? <ErrorState message={t('curriculum.loadFailed')} onRetry={() => void path.refetch()} />
        : <>
          <SectionList
            sections={sections}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            keyExtractor={item => item.id}
            contentContainerStyle={{ paddingBottom: 24 }}
            ListHeaderComponent={(
              <View className="mt-2 gap-3">
                <CurriculumCover pathId={pathId} coverUrl={data.coverUrl} />
                <ScreenHeader title={data.name} description={data.description ?? undefined} />
                <View className="flex-row flex-wrap gap-2">
                  <CefrBadge level={data.level} />
                  {data.enrollmentStatus ? <Badge tone="outline" label={t(`curriculum.enrollment.${data.enrollmentStatus}`)} /> : null}
                </View>
                {data.enrollmentStatus ? <CurriculumProgress completed={data.completedRequiredItems} total={data.totalRequiredItems} /> : null}
                {sections.every(section => section.data.length === 0) ? <EmptyState title={t('curriculum.emptyPath')} />
                  : data.locked ? <Button variant="outline" onPress={() => setAccessOpen(true)}>{t('curriculum.checkAccess')}</Button>
                  : !data.enrollmentStatus || needsInitialProgress ? (
                  <Button loading={enroll.isPending} onPress={() => enroll.mutate()}>
                    {t(needsInitialProgress ? 'curriculum.start' : 'curriculum.enroll')}
                  </Button>
                ) : next ? (
                  <Button loading={launcher.pending} onPress={() => void launcher.launch({ pathId, itemId: next.id })}>
                    {t('curriculum.continue')}
                  </Button>
                ) : null}
                {issue && !forbidden ? <ErrorState message={t(enroll.error ? 'curriculum.enrollFailed' : 'curriculum.launchFailed')}
                  onRetry={enroll.error ? () => enroll.mutate() : undefined} /> : null}
              </View>
            )}
            renderSectionHeader={({ section }) => section.data.length > 0 ? (
              <View className="mb-1 mt-5 flex-row items-center gap-2">
                <Text className="min-w-0 flex-1 font-bold" accessibilityRole="header">{section.title}</Text>
                {data.enrollmentStatus && section.required > 0 ? (
                  <Text variant="caption" numeric accessibilityLabel={t('curriculum.progress', {
                    completed: section.completed, total: section.required,
                  })}>{section.completed}/{section.required}</Text>
                ) : null}
              </View>
            ) : null}
            renderItem={({ item }) => (
              <CurriculumNode item={item} current={next?.id === item.id}
                enabled={active && canStartCurriculumItem(item) && !launcher.pending}
                onPress={() => void launcher.launch({ pathId, itemId: item.id })} />
            )}
          />
          <UpgradePromptSheet open={accessOpen || Boolean(forbidden)} featureLabel={data.name}
            error={forbidden ?? (data.locked ? new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED' }) : null)}
            featureAccess={getFeature(forbidden?.featureKey ?? data.requiredFeatureKey ?? '')}
            onClose={() => { setAccessOpen(false); enroll.reset(); launcher.reset(); }} />
        </>}
    </Screen>
  );
}
