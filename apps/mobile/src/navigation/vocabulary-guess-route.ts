import { APP_ROUTES, type CurriculumContext } from './routes';
import { isPracticeId, normalizeGuessStart, type GuessStartInput } from '@/features/vocabulary/practice-types';

export type GuessLaunch = { kind: 'CREATE'; input: GuessStartInput; curriculumContext?: CurriculumContext }
  | { kind: 'RESUME'; sessionId: string; unitId?: string; curriculumContext?: CurriculumContext };
type Params = Record<string, string | string[] | undefined>;
function single(value: string | string[] | undefined) {
  if (Array.isArray(value)) { if (value.length !== 1) throw new Error('INVALID_ROUTE'); return value[0]; }
  return value;
}
function context(raw?: string): CurriculumContext | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > 16000) throw new Error('INVALID_CONTEXT');
  const value = JSON.parse(raw) as CurriculumContext;
  if (!value || !isPracticeId(value.pathId) || !isPracticeId(value.itemId) || value.contentType !== 'VOCABULARY_REVIEW'
    || (value.sectionTitle !== undefined && typeof value.sectionTitle !== 'string')
    || (value.config !== undefined && (!value.config || typeof value.config !== 'object' || Array.isArray(value.config)))) throw new Error('INVALID_CONTEXT');
  const ids = value.config?.entryIds;
  if (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every(isPracticeId))) throw new Error('INVALID_SLICE');
  return value;
}
const sameIds = (a: string[], b: string[]) => new Set(a).size === new Set(b).size && a.every(id => b.includes(id));

/** Validated Guess Word route for Pack/Unit study and Unit-only Curriculum callers. */
export function parseGuessLaunch(params: Params): GuessLaunch | null {
  try {
    const ctx = context(single(params.curriculumContext));
    const sessionId = single(params.sessionId), unitId = single(params.unitId), packId = single(params.packId);
    if (sessionId !== undefined) {
      if (!isPracticeId(sessionId) || packId !== undefined || (unitId !== undefined && !isPracticeId(unitId))
        || (ctx && !unitId) || params.entryIds !== undefined || params.limit !== undefined) return null;
      return { kind: 'RESUME', sessionId: sessionId.toLowerCase(), ...(unitId ? { unitId: unitId.toLowerCase() } : {}), ...(ctx ? { curriculumContext: ctx } : {}) };
    }
    if (Boolean(unitId) === Boolean(packId) || (ctx && !unitId)) return null;
    const rawIds = single(params.entryIds);
    if (rawIds && rawIds.length > 6000) return null;
    const ids = rawIds !== undefined ? JSON.parse(rawIds) as string[] : ctx?.config?.entryIds;
    if (ctx?.config?.entryIds && rawIds !== undefined && (!Array.isArray(ids) || !sameIds(ids, ctx.config.entryIds))) return null;
    const rawLimit = single(params.limit);
    if (rawLimit !== undefined && !/^\d{1,3}$/.test(rawLimit)) return null;
    const rawAutoStart = single(params.autoStart);
    if (rawAutoStart !== undefined && rawAutoStart !== '1' && rawAutoStart !== '0') return null;
    const autoStart = rawAutoStart === '1';
    const input = normalizeGuessStart({ scope: { type: unitId ? 'UNIT' : 'PACK', id: (unitId ?? packId)! },
      limit: rawLimit !== undefined ? Number(rawLimit) : Math.max(30, ids?.length ?? 0), ...(ids !== undefined ? { entryIds: ids } : {}), ...(autoStart ? { autoStart: true } : {}) });
    return { kind: 'CREATE', input, ...(ctx ? { curriculumContext: ctx } : {}) };
  } catch { return null; }
}
export function buildVocabularyGuessRoute(launch: GuessLaunch) {
  const params = launch.kind === 'RESUME'
    ? { sessionId: launch.sessionId, ...(launch.unitId ? { unitId: launch.unitId } : {}) }
    : { [launch.input.scope.type === 'UNIT' ? 'unitId' : 'packId']: launch.input.scope.id,
      limit: String(launch.input.limit), ...(launch.input.entryIds ? { entryIds: JSON.stringify(launch.input.entryIds) } : {}), ...(launch.input.autoStart ? { autoStart: '1' } : {}) };
  const result = { ...params, ...(launch.curriculumContext ? { curriculumContext: JSON.stringify(launch.curriculumContext) } : {}) };
  if (!parseGuessLaunch(result)) throw new Error('INVALID_GUESS_LAUNCH');
  return { pathname: APP_ROUTES.vocabulary.guess, params: result } as const;
}
