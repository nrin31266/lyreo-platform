import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowRight, Check, Lock, Map } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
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
import { AuthImage } from '@/media/auth-image';
import { APP_ROUTES, buildCurriculumPathRoute, parseVocabularyId } from '@/navigation/routes';
import { curriculumPath, curriculumPaths, enrollInPath, type CurriculumItem } from './curriculum-api';
import { canStartCurriculumItem, nextItemInPath } from './curriculum-launcher';
import { useCurriculumLauncher } from './use-curriculum-launcher';

export function CurriculumCover({ pathId, coverUrl }: { pathId: string; coverUrl: string | null }) {
  const expected = `/api/v1/curriculum/paths/${encodeURIComponent(pathId)}/cover`;
  if (coverUrl !== expected) return null;
  return <AuthImage uri={`${getMobileEnv().coreApiUrl}${expected}`} className="aspect-[3/1] w-full overflow-hidden rounded-lg"
    cacheKey={expected} fallbackVariant="cover" />;
}

export function CurriculumProgress({ completed, total }: { completed: number; total: number }) {
  const { t } = useTranslation('mobile');
  const label = t('curriculum.progress', { completed, total });
  return (
    <View className="gap-1.5">
      <ProgressBar value={total > 0 ? 100 * completed / total : 0} accessibilityLabel={label} />
      <Text variant="caption" numeric>{label}</Text>
    </View>
  );
}

export function CurriculumListScreen() {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const client = useApiClient();
  const paths = useQuery(curriculumPaths(client));

  return (
    <Screen>
      <BackButton label={t('tabs.learn')} fallbackHref={APP_ROUTES.tabs.learn} />
      <ScreenHeader title={t('curriculum.title')} description={t('curriculum.description')} />
      {paths.isPending ? <Skeleton className="h-44 w-full" /> : paths.isError
        ? <ErrorState message={t('curriculum.loadFailed')} onRetry={() => void paths.refetch()} />
        : paths.data.length === 0 ? <EmptyState title={t('curriculum.empty')} /> : paths.data.map(path => (
          <Card key={path.id} className="gap-3" onPress={() => router.push(buildCurriculumPathRoute(path.id))}>
            <CurriculumCover pathId={path.id} coverUrl={path.coverUrl} />
            <View className="flex-row items-center gap-3">
              <Text variant="h3" className="min-w-0 flex-1">{path.name}</Text>
              <Icon icon={path.locked ? Lock : ArrowRight} tone={path.locked ? 'muted' : 'primary'} />
            </View>
            <View className="flex-row flex-wrap gap-2">
              <CefrBadge level={path.level} />
              {path.locked ? <Badge tone="outline" label={t('curriculum.locked')} /> : null}
              {path.enrollmentStatus ? <Badge tone="outline" label={t(`curriculum.enrollment.${path.enrollmentStatus}`)} /> : null}
            </View>
            {path.description ? <Text variant="caption" numberOfLines={2}>{path.description}</Text> : null}
            {path.enrollmentStatus ? <CurriculumProgress completed={path.completedRequiredItems} total={path.requiredItems} /> : null}
          </Card>
        ))}
    </Screen>
  );
}

function CurriculumNode({ item, current, enabled, onPress }: {
  item: CurriculumItem; current: boolean; enabled: boolean; onPress: () => void;
}) {
  const { t } = useTranslation('mobile');
  const status = item.progressStatus;
  return (
    <Card onPress={enabled ? onPress : undefined} variant={current ? 'subtle' : 'default'}
      className={item.required ? 'gap-2' : 'ml-5 gap-2'}>
      <View className="flex-row items-center gap-3">
        <Icon icon={status === 'COMPLETED' ? Check : status === 'LOCKED' ? Lock : Map}
          tone={status === 'COMPLETED' ? 'success' : current ? 'primary' : 'muted'} />
        <View className="min-w-0 flex-1">
          <Text variant="h3">{item.contentTitle || t(`curriculum.types.${item.contentType}`)}</Text>
          <Text variant="caption">{t(`curriculum.types.${item.contentType}`)} · {t(item.required ? 'curriculum.required' : 'curriculum.optional')}</Text>
        </View>
        {enabled ? <Icon icon={ArrowRight} tone="primary" /> : null}
      </View>
      <Text variant="caption">{t(`curriculum.itemStatus.${status}`)}</Text>
    </Card>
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
      await cache.invalidateQueries({ queryKey: queryKeys.curriculum.all() });
    },
  });
  const issue = enroll.error ?? launcher.error;
  const forbidden = issue instanceof ApiError && issue.kind === 'forbidden' ? issue : null;
  const data = path.data;
  const next = data && nextItemInPath(data);
  const active = !data?.locked && data?.enrollmentStatus === 'ACTIVE';
  const needsInitialProgress = active && !next && data.sections.some(section =>
    section.items.some(item => item.progressStatus === 'LOCKED'));

  return (
    <Screen>
      <BackButton label={t('curriculum.title')} fallbackHref={APP_ROUTES.curriculum} />
      {!pathId ? <ErrorState message={t('curriculum.unavailable')} />
        : path.isPending ? <Skeleton className="h-48 w-full" />
        : path.isError || !data ? <ErrorState message={t('curriculum.loadFailed')} onRetry={() => void path.refetch()} />
        : <>
          <CurriculumCover pathId={pathId} coverUrl={data.coverUrl} />
          <ScreenHeader title={data.name} description={data.description ?? undefined} />
          <View className="flex-row flex-wrap gap-2">
            <CefrBadge level={data.level} />
            {data.enrollmentStatus ? <Badge tone="outline" label={t(`curriculum.enrollment.${data.enrollmentStatus}`)} /> : null}
          </View>
          {data.enrollmentStatus ? <CurriculumProgress completed={data.completedRequiredItems} total={data.totalRequiredItems} /> : null}
          {data.locked ? <Button variant="outline" onPress={() => setAccessOpen(true)}>{t('curriculum.checkAccess')}</Button>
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
          {data.sections.length === 0 ? <EmptyState title={t('curriculum.emptyPath')} /> : data.sections.map(section => (
            <View key={section.id} className="gap-2.5">
              <Text variant="h2" accessibilityRole="header">{section.title}</Text>
              {section.items.map(item => <CurriculumNode key={item.id} item={item} current={next?.id === item.id}
                enabled={active && canStartCurriculumItem(item) && !launcher.pending}
                onPress={() => void launcher.launch({ pathId, itemId: item.id })} />)}
            </View>
          ))}
          <UpgradePromptSheet open={accessOpen || Boolean(forbidden)} featureLabel={data.name}
            error={forbidden ?? (data.locked ? new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED' }) : null)}
            featureAccess={getFeature(forbidden?.featureKey ?? data.requiredFeatureKey ?? '')}
            onClose={() => { setAccessOpen(false); enroll.reset(); launcher.reset(); }} />
        </>}
    </Screen>
  );
}
