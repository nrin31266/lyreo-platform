import AsyncStorage from '@react-native-async-storage/async-storage';
import { registerPurgeHandler } from '@/api/purge-registry';
import type { CurriculumContext } from '@/navigation/routes';

export type AssessmentTimerRecord = {
  mode: 'FULL_TEST' | 'DRILL_TIMED' | 'DRILL_UNTIMED';
  startedAtEpochMs: number;
  totalDurationSeconds: number | null;
  listeningRefSeconds: number | null;
  readingRefSeconds: number | null;
};

export type AssessmentDraftMeta = {
  currentStepIndex?: number;
  currentQuestionId?: string;
  timerState?: AssessmentTimerRecord;
  curriculumContext?: CurriculumContext;
};

const PREFIX = 'lyreo.assessment-draft.v1:';
const MAX_DRAFT_LENGTH = 65_536;

export type AssessmentDraftRecord = AssessmentDraftMeta & {
  sessionId: string;
  answers: Record<string, string>;
  flaggedIds: string[];
  dirty: boolean;
  updatedAt: number;
};

let writes: Promise<unknown> = Promise.resolve();
let purgeEpoch = 0;

function serialize<T>(action: () => Promise<T>): Promise<T> {
  const next = writes.then(action, action);
  writes = next.catch(() => undefined);
  return next;
}

export function buildAssessmentDraftKey(
  baseUrl: string,
  learnerId: string,
  sessionId: string,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${PREFIX}${encodeURIComponent(normalizedBase)}:${encodeURIComponent(learnerId)}:${encodeURIComponent(sessionId)}`;
}

function isValidDraft(value: unknown, sessionId: string): value is AssessmentDraftRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.sessionId !== sessionId) return false;
  if (typeof candidate.dirty !== 'boolean') return false;
  if (typeof candidate.updatedAt !== 'number' || !Number.isFinite(candidate.updatedAt)) return false;
  if (!candidate.answers || typeof candidate.answers !== 'object' || Array.isArray(candidate.answers)) {
    return false;
  }
  if (!Array.isArray(candidate.flaggedIds) || !candidate.flaggedIds.every((id) => typeof id === 'string')) {
    return false;
  }
  return Object.entries(candidate.answers as Record<string, unknown>).every(
    ([key, val]) => typeof key === 'string' && typeof val === 'string',
  );
}

function validatedMeta(draft: AssessmentDraftRecord): AssessmentDraftMeta {
  const clock = draft.timerState;
  const positive = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
  const duration = (value: unknown) => positive(value) && value <= 86_400;
  const validClock = clock && positive(clock.startedAtEpochMs) && (
    clock.mode === 'FULL_TEST' && duration(clock.totalDurationSeconds)
      && duration(clock.listeningRefSeconds) && duration(clock.readingRefSeconds)
    || clock.mode === 'DRILL_TIMED' && duration(clock.totalDurationSeconds)
    || clock.mode === 'DRILL_UNTIMED' && clock.totalDurationSeconds === null
  );
  return {
    ...(Number.isInteger(draft.currentStepIndex) && draft.currentStepIndex! >= 0 ? { currentStepIndex: draft.currentStepIndex } : {}),
    ...(typeof draft.currentQuestionId === 'string' ? { currentQuestionId: draft.currentQuestionId } : {}),
    ...(validClock ? { timerState: clock } : {}),
    ...(draft.curriculumContext ? { curriculumContext: draft.curriculumContext } : {}),
  };
}

export function readAssessmentDraft(
  baseUrl: string,
  learnerId: string,
  sessionId: string,
): Promise<AssessmentDraftRecord | null> {
  const epoch = purgeEpoch;
  const key = buildAssessmentDraftKey(baseUrl, learnerId, sessionId);
  return serialize(async () => {
    if (epoch !== purgeEpoch) return null;
    const raw = await AsyncStorage.getItem(key);
    if (epoch !== purgeEpoch || raw === null || raw.length > MAX_DRAFT_LENGTH) {
      return null;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isValidDraft(parsed, sessionId)) return null;
      const { sessionId: id, answers, flaggedIds, dirty, updatedAt } = parsed;
      return { sessionId: id, answers, flaggedIds, dirty, updatedAt, ...validatedMeta(parsed) };
    } catch {
      return null;
    }
  });
}

export function writeAssessmentDraft(
  baseUrl: string,
  learnerId: string,
  draft: AssessmentDraftRecord,
): Promise<void> {
  const epoch = purgeEpoch;
  const key = buildAssessmentDraftKey(baseUrl, learnerId, draft.sessionId);
  return serialize(async () => {
    if (epoch !== purgeEpoch || !isValidDraft(draft, draft.sessionId)) return;
    const serialized = JSON.stringify(draft);
    if (serialized.length > MAX_DRAFT_LENGTH) return;
    await AsyncStorage.setItem(key, serialized);
  });
}

export function clearAssessmentDraft(
  baseUrl: string,
  learnerId: string,
  sessionId: string,
): Promise<void> {
  const key = buildAssessmentDraftKey(baseUrl, learnerId, sessionId);
  return serialize(async () => {
    await AsyncStorage.removeItem(key);
  });
}

export function purgeAllAssessmentDrafts(): Promise<void> {
  purgeEpoch += 1;
  return serialize(async () => {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length > 0) {
      await AsyncStorage.multiRemove(keys);
    }
  });
}

registerPurgeHandler('assessment-drafts', purgeAllAssessmentDrafts);
