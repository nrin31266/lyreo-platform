import { APP_ROUTES, parseCurriculumContext, parseVocabularyId, type CurriculumContext } from './routes';

export type ToeicCollectionRoute = { year: number | 'other' };
export type ToeicDetailRoute = { testId: string; curriculumContext?: CurriculumContext };
export type ToeicSessionLaunch =
  | (ToeicDetailRoute & {
    kind: 'CREATE_FULL_TEST'; title?: string; listeningDurationSeconds?: number; readingDurationSeconds?: number;
  })
  | (ToeicDetailRoute & {
    kind: 'CREATE_DRILL'; title?: string; parts?: number[]; placementIds?: string[]; timedMinutes?: number; practiceStyle?: 'DRILL' | 'STUDY';
  })
  | { kind: 'RESUME'; sessionId: string; curriculumContext?: CurriculumContext };

type Params = Record<string, string | string[] | undefined>;

function read(params: Params, key: string) {
  const value = params[key];
  if (!Array.isArray(value)) return value;
  if (value.length === 1) return value[0];
  throw new Error('Invalid TOEIC route parameter');
}

export function validToeicParts(parts: unknown): parts is number[] {
  return Array.isArray(parts) && parts.length > 0 && parts.length <= 7
    && parts.every((part) => Number.isInteger(part) && part >= 1 && part <= 7)
    && new Set(parts).size === parts.length;
}

function curriculum(raw?: string): CurriculumContext | undefined {
  if (raw === undefined) return undefined;
  const context = raw.length <= 16_000 ? parseCurriculumContext(raw) : null;
  if (!context || !parseVocabularyId(context.pathId) || !parseVocabularyId(context.itemId)
    || (context.contentType !== 'TOEIC_DRILL' && context.contentType !== 'TOEIC_TEST')
    || (context.sectionTitle !== undefined && typeof context.sectionTitle !== 'string')
    || (context.config !== undefined && (!context.config || typeof context.config !== 'object' || Array.isArray(context.config)))
    || (context.config?.parts !== undefined && !validToeicParts(context.config.parts))
    || (context.config?.questionCount !== undefined && (!Number.isInteger(context.config.questionCount)
      || context.config.questionCount < 1 || context.config.questionCount > 200))) {
    throw new Error('Invalid TOEIC curriculum context');
  }
  return context;
}

function positiveInt(value: string | undefined, max: number) {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw new Error('Invalid duration');
  return Number(value);
}

export function parseToeicCollectionParams(params: Params): ToeicCollectionRoute | null {
  try {
    const rawYear = read(params, 'year');
    if (rawYear === 'other') return { year: 'other' };
    if (!rawYear || !/^\d{4}$/.test(rawYear)) return null;
    const year = Number(rawYear);
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return null;
    return { year };
  } catch {
    return null;
  }
}

export function parseToeicDetailParams(params: Params): ToeicDetailRoute | null {
  try {
    const testId = parseVocabularyId(read(params, 'testId'))?.toLowerCase();
    if (!testId) return null;
    return { testId, curriculumContext: curriculum(read(params, 'curriculumContext')) };
  } catch {
    return null;
  }
}

export function parseToeicSessionLaunch(params: Params): ToeicSessionLaunch | null {
  try {
    const kind = read(params, 'kind');
    const curriculumContext = curriculum(read(params, 'curriculumContext'));
    const sessionId = read(params, 'sessionId');
    const drillKeys = ['parts', 'placementIds', 'timedMinutes', 'practiceStyle'];
    const durationKeys = ['listeningDurationSeconds', 'readingDurationSeconds'];
    if (sessionId !== undefined) {
      const id = parseVocabularyId(sessionId)?.toLowerCase();
      const extras = ['testId', 'title', ...drillKeys, ...durationKeys];
      return id && (!kind || kind === 'RESUME') && extras.every((key) => params[key] === undefined)
        ? { kind: 'RESUME', sessionId: id, curriculumContext } : null;
    }
    const testId = parseVocabularyId(read(params, 'testId'))?.toLowerCase();
    if (!testId) return null;
    const title = read(params, 'title');
    if (kind === 'CREATE_FULL_TEST') {
      if (drillKeys.some((key) => params[key] !== undefined) || curriculumContext?.contentType === 'TOEIC_DRILL') return null;
      return { kind, testId, title, curriculumContext,
        listeningDurationSeconds: positiveInt(read(params, 'listeningDurationSeconds'), 86_400),
        readingDurationSeconds: positiveInt(read(params, 'readingDurationSeconds'), 86_400),
      };
    }
    if (kind !== 'CREATE_DRILL' || durationKeys.some((key) => params[key] !== undefined)
      || curriculumContext?.contentType === 'TOEIC_TEST') return null;
    const rawParts = read(params, 'parts');
    const rawIds = read(params, 'placementIds');
    if (rawParts !== undefined && rawIds !== undefined) return null;
    const parts: unknown = rawParts === undefined ? (rawIds === undefined ? curriculumContext?.config?.parts : undefined) : JSON.parse(rawParts);
    if (parts !== undefined && !validToeicParts(parts)) return null;
    if (parts && curriculumContext?.config?.parts?.some((part) => !parts.includes(part))) return null;
    const ids: unknown = rawIds === undefined ? undefined : JSON.parse(rawIds);
    if (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.length > 200
      || !ids.every((id) => typeof id === 'string' && parseVocabularyId(id)))) return null;
    const placementIds = Array.isArray(ids) ? ids.map((id: string) => id.toLowerCase()) : undefined;
    if (placementIds && new Set(placementIds).size !== placementIds.length) return null;
    const rawPracticeStyle = read(params, 'practiceStyle');
    if (rawPracticeStyle !== undefined && rawPracticeStyle !== 'DRILL' && rawPracticeStyle !== 'STUDY') return null;
    const practiceStyle = rawPracticeStyle === 'STUDY' || rawPracticeStyle === 'DRILL' ? rawPracticeStyle : undefined;
    return { kind, testId, title, curriculumContext, parts, placementIds,
      timedMinutes: positiveInt(read(params, 'timedMinutes'), 120),
      practiceStyle,
    };
  } catch {
    return null;
  }
}

export function buildToeicCollectionRoute(route: ToeicCollectionRoute) {
  return {
    pathname: APP_ROUTES.toeic.collection,
    params: { year: String(route.year) },
  } as const;
}

export function buildToeicDetailRoute(route: ToeicDetailRoute) {
  return { pathname: APP_ROUTES.toeic.detail, params: {
    testId: route.testId,
    ...(route.curriculumContext ? { curriculumContext: JSON.stringify(route.curriculumContext) } : {}),
  } } as const;
}

export function buildToeicSessionRoute(launch: ToeicSessionLaunch) {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(launch)) {
    if (value !== undefined) params[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
  }
  if (!parseToeicSessionLaunch(params)) throw new Error('Invalid TOEIC session route');
  return { pathname: APP_ROUTES.toeic.session, params } as const;
}

export const buildToeicHistoryRoute = () => ({ pathname: APP_ROUTES.toeic.history }) as const;
