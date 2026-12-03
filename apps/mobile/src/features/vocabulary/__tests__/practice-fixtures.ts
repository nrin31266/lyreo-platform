import type { GuessSession, PracticeFeedback } from '../practice-types';
export const practiceIds = {
  learner: '10000000-0000-4000-8000-000000000001', pack: '20000000-0000-4000-8000-000000000002',
  unit: '30000000-0000-4000-8000-000000000003', entry: '40000000-0000-4000-8000-000000000004',
  session: '50000000-0000-4000-8000-000000000005', question: '60000000-0000-4000-8000-000000000006',
  key: '70000000-0000-4000-8000-000000000007', other: '80000000-0000-4000-8000-000000000008',
};
export const practiceNow = Date.UTC(2026, 11, 2);
export function practiceSession(retry = false): GuessSession {
  return {
    id: practiceIds.session, packId: practiceIds.pack, unitId: practiceIds.unit, unitTitle: 'A1 unit', mode: 'GUESS_WORD', status: 'OPEN', revision: 1, ...(retry ? { interactionVersion: 2 } : {}),
    createdAt: new Date(practiceNow).toISOString(), expiresAt: new Date(practiceNow + 86400000).toISOString(), submittedAt: null,
    questions: [{ id: practiceIds.question, entryId: practiceIds.entry, unitId: practiceIds.unit, mode: 'GUESS_WORD',
      prompt: 'quả táo', secondaryPrompt: 'a fruit', pos: 'noun', ipaUk: null, ipaUs: null, audioId: null, ukAudioId: null, usAudioId: null, imageId: null,
      options: null, scrambledLetters: null, wordLengths: [5], maskedTerm: '*****', blankPositions: null, clozeSentence: 'An *****.', spanStart: 3, spanEnd: 8,
      exampleVi: 'Một quả táo.', maxHints: 4, hintsUsed: 0, hintsRemaining: 4, revealedPositions: [], checked: false, gaveUp: false,
      ...(retry ? { attemptCount: 0, wrongAttemptCount: 0, firstAttemptCorrect: null, firstAttemptHints: null, latestAttemptId: null } : {}) }],
    answers: {}, result: null, checkedFeedback: [],
  };
}
export function practiceFeedback(): PracticeFeedback {
  return { questionId: practiceIds.question, entryId: practiceIds.entry, unitId: practiceIds.unit, prompt: 'quả táo', baseTerm: 'apple',
    learnerAnswer: 'apple', correctAnswer: 'apple', correct: true, hintsUsed: 0, gaveUp: false };
}
export const practiceStart = { scope: { type: 'UNIT' as const, id: practiceIds.unit }, limit: 1 };
