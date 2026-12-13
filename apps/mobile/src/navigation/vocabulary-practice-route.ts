import { isPracticeId } from '@/features/vocabulary/practice-types';
import {
  STANDARD_PRACTICE_MODES,
  type PracticeMode,
  type StandardPracticeMode,
} from '@/features/vocabulary/study-types';
import { APP_ROUTES, type CurriculumContext } from './routes';
import { buildVocabularyGuessRoute } from './vocabulary-guess-route';

export type PracticeScope = { type: 'UNIT' | 'PACK'; id: string };

export type PracticeStartInput = {
  scope: PracticeScope;
  mode: Exclude<PracticeMode, 'GUESS_WORD'>;
  modes?: StandardPracticeMode[];
  limit: number;
  entryIds?: string[];
  autoStart?: boolean;
};

export type PracticeLaunch =
  | { kind: 'CREATE'; input: PracticeStartInput; curriculumContext?: CurriculumContext }
  | { kind: 'RESUME'; sessionId: string; unitId?: string; curriculumContext?: CurriculumContext };

type Params = Record<string, string | string[] | undefined>;

const ALLOWED_CREATE_MODES = new Set<string>([...STANDARD_PRACTICE_MODES, 'MIXED']);

function single(value: string | string[] | undefined) {
  if (Array.isArray(value)) {
    if (value.length !== 1) throw new Error('INVALID_ROUTE');
    return value[0];
  }
  return value;
}

function parseContext(raw?: string): CurriculumContext | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > 16000) throw new Error('INVALID_CONTEXT');
  const value = JSON.parse(raw) as CurriculumContext;
  if (
    !value ||
    !isPracticeId(value.pathId) ||
    !isPracticeId(value.itemId) ||
    value.contentType !== 'VOCABULARY_REVIEW' ||
    (value.sectionTitle !== undefined && typeof value.sectionTitle !== 'string') ||
    (value.config !== undefined &&
      (!value.config || typeof value.config !== 'object' || Array.isArray(value.config)))
  ) {
    throw new Error('INVALID_CONTEXT');
  }
  const ids = value.config?.entryIds;
  if (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(isPracticeId))) {
    throw new Error('INVALID_SLICE');
  }
  return value;
}

const sameIds = (a: string[], b: string[]) =>
  new Set(a).size === new Set(b).size && a.every((id) => b.includes(id));

export function normalizePracticeStart(input: PracticeStartInput): PracticeStartInput {
  if (
    !input ||
    !input.scope ||
    !['UNIT', 'PACK'].includes(input.scope.type) ||
    !isPracticeId(input.scope.id) ||
    !ALLOWED_CREATE_MODES.has(input.mode) ||
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > 100
  ) {
    throw new Error('INVALID_PRACTICE_START');
  }
  const modes = input.modes
    ? [...new Set(input.modes)].filter((m): m is StandardPracticeMode =>
        (STANDARD_PRACTICE_MODES as readonly string[]).includes(m),
      )
    : undefined;
  if (input.modes !== undefined && (!modes || modes.length === 0)) {
    throw new Error('INVALID_PRACTICE_MODES');
  }
  if (input.entryIds !== undefined) {
    if (!Array.isArray(input.entryIds) || input.entryIds.length < 1 || input.entryIds.length > 100 || !input.entryIds.every(isPracticeId)) {
      throw new Error('INVALID_PRACTICE_ENTRY_IDS');
    }
  }
  const entryIds = input.entryIds
    ? [...new Set(input.entryIds.map((id) => id.toLowerCase()))]
    : undefined;
  if (entryIds && entryIds.length > input.limit) {
    throw new Error('PRACTICE_SLICE_LIMIT_TOO_SMALL');
  }
  return {
    scope: { type: input.scope.type, id: input.scope.id.toLowerCase() },
    mode: input.mode,
    ...(modes && modes.length > 0 ? { modes } : {}),
    limit: input.limit,
    ...(entryIds ? { entryIds } : {}),
    ...(input.autoStart ? { autoStart: true } : {}),
  };
}

export function parsePracticeLaunch(params: Params): PracticeLaunch | null {
  try {
    const ctx = parseContext(single(params.curriculumContext));
    const sessionId = single(params.sessionId);
    const unitId = single(params.unitId);
    const packId = single(params.packId);
    if (sessionId !== undefined) {
      if (
        !isPracticeId(sessionId) ||
        packId !== undefined ||
        (unitId !== undefined && !isPracticeId(unitId)) ||
        (ctx && !unitId) ||
        params.entryIds !== undefined ||
        params.limit !== undefined
      ) {
        return null;
      }
      return {
        kind: 'RESUME',
        sessionId: sessionId.toLowerCase(),
        ...(unitId ? { unitId: unitId.toLowerCase() } : {}),
        ...(ctx ? { curriculumContext: ctx } : {}),
      };
    }
    if (Boolean(unitId) === Boolean(packId) || (ctx && !unitId)) return null;
    const rawMode = single(params.mode);
    const mode = (rawMode ?? 'MIXED') as Exclude<PracticeMode, 'GUESS_WORD'>;
    if (!ALLOWED_CREATE_MODES.has(mode)) return null;
    const rawModes = single(params.modes);
    const modes = rawModes ? (JSON.parse(rawModes) as StandardPracticeMode[]) : undefined;
    const rawIds = single(params.entryIds);
    if (rawIds && rawIds.length > 6000) return null;
    const ids = rawIds !== undefined ? (JSON.parse(rawIds) as string[]) : ctx?.config?.entryIds;
    if (ctx?.config?.entryIds && rawIds !== undefined && (!Array.isArray(ids) || !sameIds(ids, ctx.config.entryIds))) {
      return null;
    }
    const rawLimit = single(params.limit);
    if (rawLimit !== undefined && !/^\d{1,3}$/.test(rawLimit)) return null;
    const rawAutoStart = single(params.autoStart);
    const autoStart = rawAutoStart === '1' || rawAutoStart === 'true';
    const input = normalizePracticeStart({
      scope: { type: unitId ? 'UNIT' : 'PACK', id: (unitId ?? packId)! },
      mode,
      ...(modes ? { modes } : {}),
      limit: rawLimit !== undefined ? Number(rawLimit) : Math.max(20, ids?.length ?? 0),
      ...(ids !== undefined ? { entryIds: ids } : {}),
      ...(autoStart ? { autoStart: true } : {}),
    });
    return { kind: 'CREATE', input, ...(ctx ? { curriculumContext: ctx } : {}) };
  } catch {
    return null;
  }
}

export function buildVocabularyPracticeRoute(launch: PracticeLaunch) {
  const params =
    launch.kind === 'RESUME'
      ? { sessionId: launch.sessionId, ...(launch.unitId ? { unitId: launch.unitId } : {}) }
      : {
          [launch.input.scope.type === 'UNIT' ? 'unitId' : 'packId']: launch.input.scope.id,
          mode: launch.input.mode,
          ...(launch.input.modes?.length ? { modes: JSON.stringify(launch.input.modes) } : {}),
          limit: String(launch.input.limit),
          ...(launch.input.entryIds ? { entryIds: JSON.stringify(launch.input.entryIds) } : {}),
          ...(launch.input.autoStart ? { autoStart: '1' } : {}),
        };
  const result = {
    ...params,
    ...(launch.curriculumContext ? { curriculumContext: JSON.stringify(launch.curriculumContext) } : {}),
  };
  if (!parsePracticeLaunch(result)) throw new Error('INVALID_PRACTICE_LAUNCH');
  return { pathname: APP_ROUTES.vocabulary.practice, params: result } as const;
}

export function buildVocabularyModeRoute(input: {
  scope: PracticeScope;
  mode: PracticeMode;
  modes?: StandardPracticeMode[];
  limit: number;
  entryIds?: string[];
  autoStart?: boolean;
  curriculumContext?: CurriculumContext;
}) {
  const targetIds = input.curriculumContext?.config?.entryIds;
  // Retrying only the missed words is a standalone drill. Never label it as the full assignment.
  const retrySubset = targetIds && input.entryIds?.length
    && input.entryIds.length < targetIds.length && input.entryIds.every(id => targetIds.includes(id));
  const curriculumContext = retrySubset ? undefined : input.curriculumContext;
  const entryIds = input.entryIds ?? targetIds;
  const limit = Math.max(input.limit, entryIds?.length ?? 0);
  if (input.mode === 'GUESS_WORD') {
    return buildVocabularyGuessRoute({
      kind: 'CREATE',
      input: {
        scope: input.scope,
        limit,
        ...(entryIds ? { entryIds } : {}),
        ...(input.autoStart ? { autoStart: true } : {}),
      },
      ...(curriculumContext ? { curriculumContext } : {}),
    });
  }
  return buildVocabularyPracticeRoute({
    kind: 'CREATE',
    input: {
      scope: input.scope,
      mode: input.mode,
      ...(input.modes ? { modes: input.modes } : {}),
      limit,
      ...(entryIds ? { entryIds } : {}),
      ...(input.autoStart ? { autoStart: true } : {}),
    },
    ...(curriculumContext ? { curriculumContext } : {}),
  });
}
