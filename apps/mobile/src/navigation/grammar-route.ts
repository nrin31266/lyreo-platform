import type { ImperativeRouter } from 'expo-router';
import { APP_ROUTES, buildCurriculumPathRoute, type CurriculumContext } from './routes';

export function leaveGrammar(
  router: Pick<ImperativeRouter, 'canGoBack' | 'back' | 'replace'>, context?: CurriculumContext,
) {
  if (router.canGoBack()) router.back();
  else router.replace(context ? buildCurriculumPathRoute(context.pathId)
    : { pathname: APP_ROUTES.tabs.practice, params: { domain: 'grammar' } });
}

export type GrammarCatalogKind = 'topic' | 'subtopic' | 'bank';

export type GrammarCatalogRoute =
  | {
      kind: GrammarCatalogKind;
      catalogId: string;
      parentTitle?: string;
      curriculumContext?: CurriculumContext;
    }
  | {
      kind: 'difficulty';
      level: number;
    };

export type GrammarQuizMode = 'STUDY' | 'PRACTICE';

export type GrammarQuizLaunch =
  | {
      kind: 'CREATE';
      catalogKind: GrammarCatalogKind;
      catalogId: string;
      limit: number;
      mode?: GrammarQuizMode;
      subtopicIds?: string[];
      title?: string;
      curriculumContext?: CurriculumContext;
    }
  | {
      kind: 'CREATE_DIFFICULTY';
      level: number;
      limit: number;
      mode?: GrammarQuizMode;
      title?: string;
    }
  | {
      kind: 'RESUME';
      sessionId: string;
      curriculumContext?: CurriculumContext;
    };

type Params = Record<string, string | string[] | undefined>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isGrammarUuid(value: string | undefined): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function single(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new Error('INVALID_ROUTE');
    return value[0];
  }
  return value;
}

function isCatalogKind(value: string | undefined): value is GrammarCatalogKind {
  return value === 'topic' || value === 'subtopic' || value === 'bank';
}

function parseDifficultyLevel(raw: string | undefined): number | null {
  if (!raw || !/^[1-5]$/.test(raw)) return null;
  return Number(raw);
}

function parseQuizMode(raw: string | undefined): GrammarQuizMode | undefined {
  if (raw === undefined) return undefined;
  if (raw === 'STUDY' || raw === 'PRACTICE') return raw;
  throw new Error('INVALID_MODE');
}

function parseLimit(raw: string | undefined, fallback: number): number | null {
  if (raw === undefined) return fallback;
  if (!/^\d{1,2}$/.test(raw)) return null;
  const parsed = Number(raw);
  return parsed >= 1 && parsed <= 50 ? parsed : null;
}

function parseUuidList(raw: string | undefined): string[] | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > 4000) throw new Error('INVALID_SUBTOPICS');
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length === 0 || parsed.length > 50 || !parsed.every(isGrammarUuid)) {
    throw new Error('INVALID_SUBTOPICS');
  }
  const normalized = parsed.map((item) => item.toLowerCase());
  if (new Set(normalized).size !== normalized.length) {
    throw new Error('INVALID_SUBTOPICS');
  }
  return normalized;
}

function parseGrammarCurriculum(raw: string | undefined): CurriculumContext | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > 16000) throw new Error('INVALID_CONTEXT');
  const parsed = JSON.parse(raw) as CurriculumContext;
  if (
    !parsed ||
    !isGrammarUuid(parsed.pathId) ||
    !isGrammarUuid(parsed.itemId) ||
    parsed.contentType !== 'GRAMMAR_PRACTICE' ||
    (parsed.sectionTitle !== undefined && typeof parsed.sectionTitle !== 'string') ||
    (parsed.config !== undefined && (typeof parsed.config !== 'object' || parsed.config === null || Array.isArray(parsed.config)))
  ) {
    throw new Error('INVALID_CONTEXT');
  }
  const subtopicIds = parsed.config?.subtopicIds;
  if (
    subtopicIds !== undefined &&
    (!Array.isArray(subtopicIds) ||
      subtopicIds.length === 0 ||
      subtopicIds.length > 50 ||
      !subtopicIds.every(isGrammarUuid) ||
      new Set(subtopicIds.map((id) => id.toLowerCase())).size !== subtopicIds.length)
  ) {
    throw new Error('INVALID_CONTEXT');
  }
  const count = parsed.config?.questionCount;
  if (count !== undefined && (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 50)) {
    throw new Error('INVALID_CONTEXT');
  }
  return parsed;
}

const sameIds = (a: string[], b: string[]): boolean => {
  const left = new Set(a.map((id) => id.toLowerCase()));
  const right = new Set(b.map((id) => id.toLowerCase()));
  return left.size === right.size && [...left].every((id) => right.has(id));
};

export function parseGrammarCatalogParams(params: Params): GrammarCatalogRoute | null {
  try {
    const kind = single(params.kind);
    if (kind === 'difficulty') {
      const level = parseDifficultyLevel(single(params.level));
      if (!level || params.catalogId !== undefined || params.curriculumContext !== undefined) return null;
      return { kind: 'difficulty', level };
    }
    if (!isCatalogKind(kind)) return null;
    const catalogId = single(params.catalogId);
    if (!isGrammarUuid(catalogId)) return null;
    const parentTitle = single(params.parentTitle);
    const curriculumContext = parseGrammarCurriculum(single(params.curriculumContext));
    return {
      kind,
      catalogId: catalogId.toLowerCase(),
      ...(parentTitle ? { parentTitle } : {}),
      ...(curriculumContext ? { curriculumContext } : {}),
    };
  } catch {
    return null;
  }
}

export function buildGrammarCatalogRoute(route: GrammarCatalogRoute) {
  const params =
    route.kind === 'difficulty'
      ? { kind: 'difficulty', level: String(route.level) }
      : {
          kind: route.kind,
          catalogId: route.catalogId,
          ...(route.parentTitle ? { parentTitle: route.parentTitle } : {}),
          ...(route.curriculumContext ? { curriculumContext: JSON.stringify(route.curriculumContext) } : {}),
        };
  if (!parseGrammarCatalogParams(params)) throw new Error('INVALID_GRAMMAR_CATALOG_ROUTE');
  return { pathname: APP_ROUTES.grammar.catalog, params } as const;
}

export function parseGrammarQuizLaunch(params: Params): GrammarQuizLaunch | null {
  try {
    const curriculumContext = parseGrammarCurriculum(single(params.curriculumContext));
    const sessionId = single(params.sessionId);
    if (sessionId !== undefined) {
      if (
        !isGrammarUuid(sessionId) ||
        params.kind !== undefined ||
        params.catalogId !== undefined ||
        params.level !== undefined ||
        params.subtopicIds !== undefined ||
        params.limit !== undefined
      ) {
        return null;
      }
      return {
        kind: 'RESUME',
        sessionId: sessionId.toLowerCase(),
        ...(curriculumContext ? { curriculumContext } : {}),
      };
    }

    const kind = single(params.kind);
    const title = single(params.title);
    const mode = parseQuizMode(single(params.mode));
    if (kind === 'difficulty') {
      const level = parseDifficultyLevel(single(params.level));
      const limit = parseLimit(single(params.limit), 10);
      if (!level || !limit || params.catalogId !== undefined || params.subtopicIds !== undefined || curriculumContext) {
        return null;
      }
      return {
        kind: 'CREATE_DIFFICULTY',
        level,
        limit,
        ...(mode ? { mode } : {}),
        ...(title ? { title } : {}),
      };
    }

    if (!isCatalogKind(kind)) return null;
    const catalogId = single(params.catalogId);
    if (!isGrammarUuid(catalogId) || params.level !== undefined) return null;

    const rawSubtopics = parseUuidList(single(params.subtopicIds));
    if (kind === 'bank' && rawSubtopics) return null;
    if (kind === 'subtopic' && rawSubtopics && (rawSubtopics.length !== 1 || rawSubtopics[0] !== catalogId.toLowerCase())) {
      return null;
    }

    const ctxSubtopics = curriculumContext?.config?.subtopicIds?.map((id) => id.toLowerCase());
    if (ctxSubtopics && rawSubtopics && !sameIds(rawSubtopics, ctxSubtopics)) {
      return null;
    }
    const subtopicIds = rawSubtopics ?? (kind === 'topic' ? ctxSubtopics : undefined);
    const defaultLimit = curriculumContext?.config?.questionCount ?? 10;
    const limit = parseLimit(single(params.limit), defaultLimit);
    if (!limit) return null;

    return {
      kind: 'CREATE',
      catalogKind: kind,
      catalogId: catalogId.toLowerCase(),
      limit,
      ...(mode ? { mode } : {}),
      ...(subtopicIds ? { subtopicIds } : {}),
      ...(title ? { title } : {}),
      ...(curriculumContext ? { curriculumContext } : {}),
    };
  } catch {
    return null;
  }
}

export function buildGrammarQuizRoute(launch: GrammarQuizLaunch) {
  let params: Record<string, string>;
  if (launch.kind === 'RESUME') {
    params = {
      sessionId: launch.sessionId,
      ...(launch.curriculumContext ? { curriculumContext: JSON.stringify(launch.curriculumContext) } : {}),
    };
  } else if (launch.kind === 'CREATE_DIFFICULTY') {
    params = {
      kind: 'difficulty',
      level: String(launch.level),
      limit: String(launch.limit),
      ...(launch.mode ? { mode: launch.mode } : {}),
      ...(launch.title ? { title: launch.title } : {}),
    };
  } else {
    params = {
      kind: launch.catalogKind,
      catalogId: launch.catalogId,
      limit: String(launch.limit),
      ...(launch.mode ? { mode: launch.mode } : {}),
      ...(launch.subtopicIds?.length ? { subtopicIds: JSON.stringify(launch.subtopicIds) } : {}),
      ...(launch.title ? { title: launch.title } : {}),
      ...(launch.curriculumContext ? { curriculumContext: JSON.stringify(launch.curriculumContext) } : {}),
    };
  }
  if (!parseGrammarQuizLaunch(params)) throw new Error('INVALID_GRAMMAR_QUIZ_LAUNCH');
  return { pathname: APP_ROUTES.grammar.session, params } as const;
}

export function buildGrammarHistoryRoute() {
  return { pathname: APP_ROUTES.grammar.history } as const;
}
