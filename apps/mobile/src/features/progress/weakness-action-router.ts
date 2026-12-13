import type { Href } from 'expo-router';
import type { ApiClient } from '@/api/client';
import { ApiError } from '@/api/errors';
import { fetchGrammarCatalogDetail } from '@/features/grammar/grammar-api';
import { getLexiconEntry } from '@/features/lexicon/api';
import { fetchToeicCatalogPage, fetchToeicCatalogDetail } from '@/features/toeic/toeic-api';
import { getVocabularyUnit } from '@/features/vocabulary/study-api';
import { buildGrammarQuizRoute } from '@/navigation/grammar-route';
import { APP_ROUTES, buildLexiconEntryRoute, buildVocabularyDueRoute, buildVocabularyUnitRoute, parseVocabularyId } from '@/navigation/routes';
import { buildToeicSessionRoute } from '@/navigation/toeic-route';
import { buildVocabularyPracticeRoute } from '@/navigation/vocabulary-practice-route';

export type LearnerWeakness = {
  weaknessType: string;
  weaknessKey: string;
  severity: number;
  sampleCount: number;
  label?: string | null;
  labelEn?: string | null;
};

function lessonFilter(key: string) {
  const activity = ['WATCH', 'DICTATION', 'SHADOWING'].includes(key) ? key : undefined;
  return { pathname: APP_ROUTES.lessons, params: { activity } } as const;
}

function isMissing(error: unknown) {
  return error instanceof ApiError && error.kind === 'notFound';
}

async function grammarDestination(client: ApiClient, id: string | null, signal?: AbortSignal): Promise<Href> {
  if (!id) return APP_ROUTES.tabs.practice;
  for (const kind of ['subtopic', 'topic'] as const) {
    try {
      const catalog = await fetchGrammarCatalogDetail(client, kind, id, signal);
      if (catalog.locked) throw new ApiError({ kind: 'forbidden',
        code: catalog.lockReason === 'FEATURE_GRANT_REQUIRED' ? 'FEATURE_ENTITLEMENT_REQUIRED' : 'ACCESS_DENIED',
        featureKey: catalog.requiredFeatureKey ?? undefined });
      if (catalog.questionCount === 0) return APP_ROUTES.tabs.practice;
      return buildGrammarQuizRoute({ kind: 'CREATE', catalogKind: kind, catalogId: id,
        mode: 'PRACTICE', limit: Math.min(10, catalog.questionCount), title: catalog.title });
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  return APP_ROUTES.tabs.practice;
}

async function toeicDestination(
  client: ApiClient, selection: number | 'LISTENING' | 'READING', signal?: AbortSignal,
): Promise<Href> {
  let page = 0;
  for (;;) {
    const response = await fetchToeicCatalogPage(client, page, 40, undefined, signal);
    for (const test of response.items) {
      if (test.locked) continue;
      try {
        // Catalog pages omit the part breakdown to keep the list small.
        const detail = test.parts.length ? test : await fetchToeicCatalogDetail(client, test.id, signal);
        if (detail.locked) continue;
        const parts = detail.parts.filter(part => part.questionCount > 0 && (
          typeof selection === 'number' ? part.part === selection : part.section === selection
        )).map(part => part.part);
        if (parts.length) return buildToeicSessionRoute({ kind: 'CREATE_DRILL', testId: detail.id,
          title: detail.title, parts, practiceStyle: 'DRILL' });
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    }
    if (!response.hasMore) return APP_ROUTES.tabs.practice;
    page += 1;
  }
}

export async function resolveWeaknessAction(
  client: ApiClient, { weaknessType, weaknessKey }: LearnerWeakness, signal?: AbortSignal,
): Promise<Href | null> {
  const key = weaknessKey.trim();
  const id = parseVocabularyId(key);
  switch (weaknessType) {
    case 'GRAMMAR_TOPIC':
      return grammarDestination(client, id, signal);
    case 'VOCABULARY_UNIT':
      if (!id) return APP_ROUTES.tabs.vocabulary;
      try {
        const unit = await getVocabularyUnit(client, id, signal);
        return unit.modeAvailability.MIXED > 0 ? buildVocabularyPracticeRoute({
          kind: 'CREATE', input: { scope: { type: 'UNIT', id }, mode: 'MIXED', limit: 12, autoStart: true },
        }) : buildVocabularyUnitRoute(id);
      } catch (error) {
        if (!isMissing(error)) throw error;
        return APP_ROUTES.tabs.vocabulary;
      }
    case 'VOCABULARY':
      if (id) {
        try {
          await getLexiconEntry(client, { headwordId: id }, signal);
          return buildLexiconEntryRoute({ headwordId: id });
        } catch (error) {
          if (!isMissing(error)) throw error;
        }
      }
      return buildVocabularyDueRoute(id ? { focusCardId: id } : undefined);
    case 'TOEIC_PART':
      return /^[1-7]$/.test(key) ? toeicDestination(client, Number(key), signal) : APP_ROUTES.tabs.practice;
    case 'TOEIC_SECTION':
      return key === 'LISTENING' || key === 'READING' ? toeicDestination(client, key, signal) : APP_ROUTES.tabs.practice;
    case 'LESSON_ACTIVITY':
      return lessonFilter(key);
    case 'SHADOWING_ASSESSMENT':
      return lessonFilter('SHADOWING');
    default:
      return null;
  }
}

export function supportsWeaknessAction(type: string) {
  return ['GRAMMAR_TOPIC', 'VOCABULARY_UNIT', 'VOCABULARY', 'TOEIC_PART',
    'TOEIC_SECTION', 'LESSON_ACTIVITY', 'SHADOWING_ASSESSMENT'].includes(type);
}
