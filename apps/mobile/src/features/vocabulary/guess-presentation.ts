import { ApiError } from '@/api/errors';
import type { GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { PracticeContractError, type GuessSession, type PracticeFeedback } from './practice-types';
import { PracticeRecoveryError } from './practice-session-coordinator';

export function matchesGuessLaunch(session: GuessSession, launch: GuessLaunch) {
  const targets = launch.curriculumContext?.config?.entryIds;
  if (targets && (!session.unitId || targets.some(id => !session.questions.some(q => q.entryId === id)))) return false;
  if (launch.kind === 'RESUME') return session.id === launch.sessionId && (!launch.unitId || session.unitId === launch.unitId);
  const { scope, entryIds } = launch.input;
  if ((scope.type === 'UNIT' ? session.unitId : session.packId) !== scope.id || (scope.type === 'PACK' && session.unitId !== null)) return false;
  return !entryIds || (new Set(session.questions.map(q => q.entryId)).size === entryIds.length
    && entryIds.every(id => session.questions.some(q => q.entryId === id)));
}
export function feedbackKind(value: PracticeFeedback) {
  return value.gaveUp ? 'gaveUp' : value.correct ? 'correct' : value.learnerAnswer === null ? 'unanswered' : 'incorrect';
}
export function guessSummary(session: GuessSession) {
  if (session.status !== 'SUBMITTED' || !session.result) return null;
  const counts = { correct: 0, incorrect: 0, gaveUp: 0, unanswered: 0 };
  session.result.questions.forEach(f => { counts[feedbackKind(f)]++; });
  return { ...counts, total: session.result.totalCount, accuracy: session.result.accuracyPercent };
}
export function guessErrorKey(error: unknown) {
  if (error instanceof PracticeRecoveryError) {
    if (['STALE_REVISION', 'STATE_CONFLICT', 'IDEMPOTENCY_CONFLICT'].includes(error.code)) return 'guessWord.errors.conflict';
    if (error.code === 'SESSION_EXPIRED') return 'guessWord.errors.expired';
    if (error.code === 'INCOMPLETE_SCOPE') return 'guessWord.errors.incomplete';
    if (error.code === 'CREATE_RECEIPT_EXPIRED') return 'guessWord.errors.oldCreate';
    if (error.code === 'REJECTED') return 'guessWord.errors.rejected';
    if (error.code.includes('STORE')) return 'guessWord.errors.storage';
  }
  if (error instanceof PracticeContractError) return 'guessWord.errors.contract';
  if (error instanceof ApiError) {
    if (error.status === 401) return 'guessWord.errors.auth';
    if (error.status === 403) return 'guessWord.errors.access';
    if (error.status === 404) return 'guessWord.errors.notFound';
    if (error.status === 429) return 'guessWord.errors.rateLimit';
    if (error.status === 409) return 'guessWord.errors.conflict';
    if (error.status === 400 || error.status === 422) return 'guessWord.errors.rejected';
    if (error.kind === 'network' || error.kind === 'timeout' || error.kind === 'aborted') return 'guessWord.errors.network';
  }
  return 'guessWord.errors.load';
}
