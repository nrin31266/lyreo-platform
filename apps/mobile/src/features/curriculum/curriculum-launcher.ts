import type { QueryClient } from '@tanstack/react-query';
import type { Href } from 'expo-router';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { fetchGrammarCatalogDetail } from '@/features/grammar/grammar-api';
import { getLessonDetail } from '@/features/lessons/api';
import { fetchToeicCatalogDetail } from '@/features/toeic/toeic-api';
import { buildGrammarQuizRoute } from '@/navigation/grammar-route';
import { buildLessonActivityRoute, buildLessonRoute, type CurriculumContext } from '@/navigation/routes';
import { buildToeicDetailRoute, buildToeicSessionRoute } from '@/navigation/toeic-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';
import { curriculumPath, type CurriculumItem, type PathDetail } from './curriculum-api';

export type CurriculumLaunchTarget = { pathId: string; itemId: string };

export function canStartCurriculumItem(item: CurriculumItem) {
  return item.progressStatus === 'UNLOCKED' || item.progressStatus === 'IN_PROGRESS';
}

export function nextItemInPath(path: PathDetail) {
  if (path.locked || path.enrollmentStatus !== 'ACTIVE') return undefined;
  const items = path.sections.flatMap(section => section.items).filter(canStartCurriculumItem);
  return items.find(item => item.required) ?? items[0];
}

export async function resolveCurriculumLaunch(
  client: ApiClient,
  cache: QueryClient,
  target: CurriculumLaunchTarget,
): Promise<Href> {
  const path = await cache.fetchQuery({ ...curriculumPath(client, target.pathId), staleTime: 0 });
  if (path.id !== target.pathId) throw new ApiError({ kind: 'conflict' });
  if (path.locked) {
    throw new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED',
      featureKey: path.requiredFeatureKey ?? undefined });
  }
  const section = path.sections.find(candidate => candidate.items.some(item => item.id === target.itemId));
  const item = section?.items.find(candidate => candidate.id === target.itemId);
  if (path.enrollmentStatus !== 'ACTIVE' || !section || !item || !canStartCurriculumItem(item)) {
    throw new ApiError({ kind: 'conflict' });
  }
  const context: CurriculumContext = {
    pathId: path.id, itemId: item.id, sectionTitle: section.title,
    contentType: item.contentType, config: item.config,
  };
  return routeForCurriculumItem(client, cache, item, context);
}

export async function routeForCurriculumItem(
  client: ApiClient, cache: QueryClient, item: CurriculumItem, context: CurriculumContext,
): Promise<Href> {
  const id = item.contentReferenceId;
  const config = item.config;

  switch (item.contentType) {
    case 'LESSON': {
      if (!config.activityType) return buildLessonRoute({ lessonId: id, curriculumContext: context });
      const lesson = await cache.fetchQuery({
        queryKey: queryKeys.lessons.detail(id),
        queryFn: ({ signal }) => getLessonDetail(client, id, signal),
      });
      if (lesson.locked) throw new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED',
        featureKey: lesson.requiredFeatureKey ?? undefined });
      const activity = lesson.activities.find(entry => entry.enabled && entry.activityType === config.activityType);
      if (!activity) throw new ApiError({ kind: 'notFound' });
      return buildLessonActivityRoute({ lessonId: id, activityId: activity.id, curriculumContext: context });
    }
    case 'VOCABULARY_REVIEW':
      return buildVocabularyPracticeRoute({
        kind: 'CREATE',
        input: {
          scope: { type: 'UNIT', id },
          mode: 'MIXED',
          limit: Math.max(20, config.entryIds?.length ?? 0),
          entryIds: config.entryIds,
          autoStart: true,
        },
        curriculumContext: context,
      });
    case 'GRAMMAR_PRACTICE': {
      for (const kind of ['topic', 'subtopic', 'bank'] as const) {
        try {
          const catalog = await cache.fetchQuery({
            queryKey: queryKeys.grammar.detail(kind, id),
            queryFn: ({ signal }) => fetchGrammarCatalogDetail(client, kind, id, signal),
            retry: false,
          });
          if (catalog.locked) throw new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED',
            featureKey: catalog.requiredFeatureKey ?? undefined });
          return buildGrammarQuizRoute({
            kind: 'CREATE', catalogKind: kind, catalogId: id, mode: 'PRACTICE',
            limit: config.questionCount ?? 10, subtopicIds: kind === 'topic' ? config.subtopicIds : undefined,
            title: item.contentTitle ?? undefined, curriculumContext: context,
          });
        } catch (error) {
          if (!(error instanceof ApiError) || error.kind !== 'notFound') throw error;
        }
      }
      throw new ApiError({ kind: 'notFound' });
    }
    case 'TOEIC_DRILL': {
      const catalog = await cache.fetchQuery({
        queryKey: queryKeys.toeic.detail(id),
        queryFn: ({ signal }) => fetchToeicCatalogDetail(client, id, signal),
      });
      if (catalog.locked) throw new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED',
        featureKey: catalog.requiredFeatureKey ?? undefined });
      const parts = config.parts ?? catalog.parts.map(entry => entry.part);
      const availableParts = catalog.parts.filter(entry => parts.includes(entry.part));
      if (!parts.length || parts.length !== availableParts.length ||
        availableParts.reduce((count, entry) => count + entry.questionCount, 0) < (config.questionCount ?? 1)) {
        throw new ApiError({ kind: 'conflict' });
      }
      return buildToeicSessionRoute({ kind: 'CREATE_DRILL', testId: id, title: catalog.title,
        parts, practiceStyle: 'DRILL', curriculumContext: context });
    }
    case 'TOEIC_TEST':
      return buildToeicDetailRoute({ testId: id, curriculumContext: context });
  }
}
