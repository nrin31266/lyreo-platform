import type { PracticeMode } from './study-types';

export type PracticeScope = { type: 'UNIT' | 'PACK'; id: string };
export type GuessStartInput = { scope: PracticeScope; limit: number; entryIds?: string[]; interactionVersion?: 1 | 2; autoStart?: boolean };
export type PracticeReveal = {
  ipaUk?: string | null;
  ipaUs?: string | null;
  ukAudioUrl?: string | null;
  usAudioUrl?: string | null;
  meaningVi?: string | null;
  definitionEn?: string | null;
  example?: string | null;
  exampleVi?: string | null;
};
export type PracticeFeedback = PracticeReveal & {
  questionId: string; entryId: string; unitId: string | null; prompt: string; baseTerm: string;
  learnerAnswer: string | null; correctAnswer: string; correct: boolean; hintsUsed: number; gaveUp: boolean;
};
export type PracticeQuestion = {
  id: string; entryId: string; unitId: string | null; mode: PracticeMode; prompt: string;
  secondaryPrompt: string | null; pos: string | null; ipaUk: string | null; ipaUs: string | null;
  audioId: string | null; ukAudioId: string | null; usAudioId: string | null; imageId: string | null;
  options: { key: string; text: string }[] | null; scrambledLetters: string[] | null;
  wordLengths: number[] | null; maskedTerm: string; blankPositions: number[] | null;
  clozeSentence: string | null; spanStart: number | null; spanEnd: number | null; exampleVi: string | null;
  maxHints: number; hintsUsed: number; hintsRemaining: number; revealedPositions: number[];
  checked: boolean; gaveUp: boolean;
  attemptCount?: number | null; wrongAttemptCount?: number | null; firstAttemptCorrect?: boolean | null;
  firstAttemptHints?: number | null; latestAttemptId?: string | null;
};
export type RetryStats = { firstAttemptCorrectCount: number; firstAttemptAccuracyPercent: number; correctAfterRetryCount: number;
  gaveUpCount: number; unfinishedCount: number; completedCount: number; unassistedFirstCorrectCount: number;
  attemptCount: number; wrongAttemptCount: number; hintsUsed: number };
export type PracticeResult = { retryStats?: RetryStats | null; correctCount: number; totalCount: number; accuracyPercent: number; questions: PracticeFeedback[] };
export type GuessSession = {
  id: string; packId: string; unitId: string | null; unitTitle: string; mode: 'GUESS_WORD'; interactionVersion?: 1 | 2;
  status: 'OPEN' | 'SUBMITTED' | 'EXPIRED'; revision: number;
  createdAt: string; expiresAt: string; submittedAt: string | null;
  questions: PracticeQuestion[]; answers: Record<string, string>;
  result: PracticeResult | null; checkedFeedback: PracticeFeedback[];
};
export type PracticeHint = { questionId: string; maskedTerm: string; revealedPositions: number[]; hintsUsed: number; hintsRemaining: number };
export type PracticeCheck = Omit<PracticeFeedback, 'baseTerm' | 'correctAnswer'> & { revision: number;
  baseTerm?: string; correctAnswer?: string; retryAllowed?: boolean | null; attemptCount?: number | null;
  wrongAttemptCount?: number | null; firstAttemptCorrect?: boolean | null; firstAttemptHints?: number | null; attemptId?: string | null };

export type CheckInput = { revision: number; answer?: string; giveUp: boolean };
export type PracticeApi = {
  create(input: GuessStartInput, key: string, signal: AbortSignal): Promise<GuessSession>;
  get(id: string, signal: AbortSignal): Promise<GuessSession>;
  hint(id: string, questionId: string, key: string, signal: AbortSignal): Promise<PracticeHint>;
  check(id: string, questionId: string, input: CheckInput, signal: AbortSignal, key?: string): Promise<PracticeCheck>;
  submit(id: string, revision: number, key: string, signal: AbortSignal): Promise<GuessSession>;
};

export class PracticeContractError extends Error {
  constructor() { super('PRACTICE_CONTRACT_INVALID'); }
}
export const isPracticeId = (value: unknown): value is string => typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const clonePractice = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export function normalizeGuessStart(input: GuessStartInput): GuessStartInput {
  if (!input || (input.interactionVersion !== undefined && ![1, 2].includes(input.interactionVersion)) || !input.scope || !['UNIT', 'PACK'].includes(input.scope.type) || !isPracticeId(input.scope.id)
    || !Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100
    || (input.entryIds !== undefined && (!Array.isArray(input.entryIds) || input.entryIds.length < 1
      || input.entryIds.length > 100 || !input.entryIds.every(isPracticeId)))) throw new PracticeContractError();
  const entryIds = input.entryIds ? [...new Set(input.entryIds.map(id => id.toLowerCase()))] : undefined;
  // A Mobile slice represents the whole requested target, never a silently truncated curriculum item.
  if (entryIds && entryIds.length > input.limit) throw new PracticeContractError();
  return { scope: { type: input.scope.type, id: input.scope.id.toLowerCase() }, limit: input.limit, ...(input.interactionVersion ? { interactionVersion: input.interactionVersion } : {}), ...(entryIds ? { entryIds } : {}), ...(input.autoStart ? { autoStart: true } : {}) };
}
