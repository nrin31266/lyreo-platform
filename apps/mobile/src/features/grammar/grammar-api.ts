import type { ApiClient } from '@/api/client';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';
import type { GrammarCatalogKind } from '@/navigation/grammar-route';
import type {
  GrammarCatalogItem,
  GrammarCatalogPage,
  GrammarDifficultyLevel,
  StartGrammarCatalogSessionInput,
  StartGrammarDifficultySessionInput,
} from './grammar-types';

export function fetchGrammarCatalogPage(
  client: ApiClient,
  params: { kind: GrammarCatalogKind; parentId?: string; page?: number; size?: number },
  signal?: AbortSignal,
): Promise<GrammarCatalogPage> {
  const query = new URLSearchParams({
    page: String(params.page ?? 0),
    size: String(params.size ?? 30),
  });
  if (params.parentId) {
    query.set('parentId', params.parentId);
  }
  return client.request<GrammarCatalogPage>(
    `/api/v1/grammar/catalogs/${encodeURIComponent(params.kind)}/page?${query.toString()}`,
    { signal },
  );
}

export function fetchGrammarCatalogDetail(
  client: ApiClient,
  kind: GrammarCatalogKind,
  id: string,
  signal?: AbortSignal,
): Promise<GrammarCatalogItem> {
  return client.request<GrammarCatalogItem>(
    `/api/v1/grammar/catalogs/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`,
    { signal },
  );
}

export function fetchGrammarDifficultyLevels(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<GrammarDifficultyLevel[]> {
  return client.request<GrammarDifficultyLevel[]>('/api/v1/grammar/difficulty-levels', {
    signal,
  });
}

export function fetchGrammarDifficultyLevel(
  client: ApiClient,
  level: number,
  signal?: AbortSignal,
): Promise<GrammarDifficultyLevel> {
  return client.request<GrammarDifficultyLevel>(
    `/api/v1/grammar/difficulty-levels/${encodeURIComponent(String(level))}`,
    { signal },
  );
}

export function startGrammarSession(
  client: ApiClient,
  input: StartGrammarCatalogSessionInput,
): Promise<AssessmentSessionView> {
  const body: {
    limit: number;
    mode?: string;
    itemIds?: string[];
    subtopicIds?: string[];
  } = {
    limit: Math.min(50, Math.max(1, Math.round(input.limit))),
  };
  if (input.mode) {
    body.mode = input.mode;
  }
  if (input.itemIds && input.itemIds.length > 0) {
    body.itemIds = input.itemIds;
  }
  // Bank catalogs reject subtopicIds; only forward subtopicIds when filtering a topic.
  if (input.kind === 'topic' && input.subtopicIds && input.subtopicIds.length > 0) {
    body.subtopicIds = input.subtopicIds;
  }

  return client.request<AssessmentSessionView>(
    `/api/v1/grammar/catalogs/${encodeURIComponent(input.kind)}/${encodeURIComponent(input.id)}/sessions`,
    {
      method: 'POST',
      headers: {
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify(body),
    },
  );
}

export function startGrammarDifficultySession(
  client: ApiClient,
  input: StartGrammarDifficultySessionInput,
): Promise<AssessmentSessionView> {
  const body: { limit: number; mode?: string; itemIds?: string[] } = {
    limit: Math.min(50, Math.max(1, Math.round(input.limit))),
  };
  if (input.mode) {
    body.mode = input.mode;
  }
  if (input.itemIds && input.itemIds.length > 0) {
    body.itemIds = input.itemIds;
  }
  return client.request<AssessmentSessionView>(
    `/api/v1/grammar/difficulty-levels/${encodeURIComponent(String(input.level))}/sessions`,
    {
      method: 'POST',
      headers: {
        'Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify(body),
    },
  );
}
