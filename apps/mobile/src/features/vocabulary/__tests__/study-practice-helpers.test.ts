import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMissingLettersAnswer,
  extractMissingLettersSlots,
  formatSessionTimeLeft,
  hydrateScrambledIndices,
  joinScrambledLetters,
  stripLockedPracticeAnswers,
  validateEntrySliceCoverage,
} from '../study-practice-helpers';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  parsePracticeLaunch,
} from '@/navigation/vocabulary-practice-route';
import { APP_ROUTES } from '@/navigation/routes';

const UNIT_ID = '11111111-1111-4111-8111-111111111111';
const PACK_ID = '22222222-2222-4222-8222-222222222222';
const ENTRY_A = '33333333-3333-4333-8333-333333333333';
const ENTRY_B = '44444444-4444-4444-8444-444444444444';
const SESSION_ID = '55555555-5555-4555-8555-555555555555';

test('buildVocabularyPracticeRoute and parsePracticeLaunch round-trip modes, entryIds slice, autoStart and RESUME', () => {
  const created = buildVocabularyPracticeRoute({
    kind: 'CREATE',
    input: {
      scope: { type: 'UNIT', id: UNIT_ID },
      mode: 'MIXED',
      modes: ['CHOOSE_MEANING', 'LISTEN_WRITE'],
      limit: 12,
      entryIds: [ENTRY_A, ENTRY_B],
      autoStart: true,
    },
  });
  assert.equal(created.pathname, APP_ROUTES.vocabulary.practice);
  const parsed = parsePracticeLaunch(created.params);
  assert.deepEqual(parsed, {
    kind: 'CREATE',
    input: {
      scope: { type: 'UNIT', id: UNIT_ID },
      mode: 'MIXED',
      modes: ['CHOOSE_MEANING', 'LISTEN_WRITE'],
      limit: 12,
      entryIds: [ENTRY_A, ENTRY_B],
      autoStart: true,
    },
  });

  const guess = buildVocabularyModeRoute({
    scope: { type: 'PACK', id: PACK_ID },
    mode: 'GUESS_WORD',
    limit: 10,
  });
  assert.equal(guess.pathname, APP_ROUTES.vocabulary.guess);

  const resumed = buildVocabularyPracticeRoute({
    kind: 'RESUME',
    sessionId: SESSION_ID,
    unitId: UNIT_ID,
  });
  assert.deepEqual(parsePracticeLaunch(resumed.params), {
    kind: 'RESUME',
    sessionId: SESSION_ID,
    unitId: UNIT_ID,
  });

  // Limit smaller than entryIds slice is rejected.
  assert.equal(
    parsePracticeLaunch({
      unitId: UNIT_ID,
      mode: 'MIXED',
      limit: '1',
      entryIds: JSON.stringify([ENTRY_A, ENTRY_B]),
    }),
    null,
  );
  // Guessing mode cannot launch via vocabulary-practice.
  assert.equal(
    parsePracticeLaunch({ unitId: UNIT_ID, mode: 'GUESS_WORD', limit: '10' }),
    null,
  );
});

test('LETTER_SCRAMBLE helpers join wordLengths spaces and hydrate duplicate letters cleanly', () => {
  const letters = ['p', 'a', 'e', 'k', 'u', 't']; // target: "take up" -> lengths [4, 2]
  const indices = [5, 1, 3, 2, 4, 0]; // t a k e u p
  const joined = joinScrambledLetters(indices, letters, [4, 2]);
  assert.equal(joined, 'take up');

  const poolWithDupes = ['p', 'a', 'p', 'l', 'e']; // apple
  const hydrated = hydrateScrambledIndices('apple', poolWithDupes);
  assert.deepEqual(hydrated, [1, 0, 2, 3, 4]);
  assert.equal(joinScrambledLetters(hydrated, poolWithDupes, [5]), 'apple');
});

test('MISSING_LETTERS helpers build and extract blank positions while preserving spaces', () => {
  const masked = 't_k_ u_';
  const blankPositions = [1, 3, 6];
  const answer = buildMissingLettersAnswer(masked, blankPositions, ['a', 'e', 'p']);
  assert.equal(answer, 'take up');
  assert.deepEqual(extractMissingLettersSlots(answer, masked, blankPositions), ['a', 'e', 'p']);
  assert.equal(buildMissingLettersAnswer(masked, blankPositions, ['', '', '']), '');
});

test('stripLockedPracticeAnswers removes checked/gaveUp and invalid MCQ keys', () => {
  const questions = [
    { id: 'q1', mode: 'CHOOSE_MEANING' as const, options: [{ key: 'A', text: '1' }, { key: 'B', text: '2' }], checked: false, gaveUp: false },
    { id: 'q2', mode: 'CHOOSE_WORD' as const, options: [{ key: 'A', text: 'x' }], checked: true, gaveUp: false },
    { id: 'q3', mode: 'LISTEN_WRITE' as const, options: null, checked: false, gaveUp: true },
    { id: 'q4', mode: 'CONTEXT_CLOZE' as const, options: null, checked: false, gaveUp: false },
  ];
  const filtered = stripLockedPracticeAnswers(questions, {
    q1: 'B',
    q2: 'A',
    q3: 'done',
    q4: 'banana',
    unknown: 'ignored',
  });
  assert.deepEqual(filtered, { q1: 'B', q4: 'banana' });
  assert.deepEqual(
    stripLockedPracticeAnswers(questions, { q1: 'Z', q4: '   ' }),
    {},
  );
});

test('validateEntrySliceCoverage and formatSessionTimeLeft report accurate status', () => {
  const ok = validateEntrySliceCoverage(
    {
      questions: [
        { entryId: ENTRY_A } as never,
        { entryId: ENTRY_B } as never,
      ],
    },
    [ENTRY_A, ENTRY_B],
  );
  assert.equal(ok, true);
  assert.equal(
    validateEntrySliceCoverage({ questions: [{ entryId: ENTRY_A } as never] }, [ENTRY_A, ENTRY_B]),
    false,
  );

  const now = Date.parse('2026-12-08T10:00:00Z');
  assert.deepEqual(formatSessionTimeLeft('2026-12-08T13:30:00Z', now), { kind: 'hours', value: 4 });
  assert.deepEqual(formatSessionTimeLeft('2026-12-08T10:25:00Z', now), { kind: 'minutes', value: 25 });
  assert.deepEqual(formatSessionTimeLeft('2026-12-08T09:59:00Z', now), { kind: 'expired', value: 0 });
});

test('displays the label of a selected option and keeps a cloze inflection as the answer', async () => {
  const { resolveOptionDisplay, resolvePracticeMeaning } = await import('../study-practice-helpers');
  const choice = { mode: 'CHOOSE_MEANING', options: [{ key: 'B', text: 'quả táo' }],
    secondaryPrompt: 'a kind of fruit' } as import('../study-practice-types').StandardPracticeQuestion;
  const feedback = { correctAnswer: 'B', meaningVi: 'quả táo' } as import('../practice-types').PracticeFeedback;
  assert.equal(resolveOptionDisplay(choice, feedback.correctAnswer), 'B · quả táo');
  assert.equal(resolvePracticeMeaning(choice, feedback), 'quả táo');
  const cloze = { ...choice, options: null, mode: 'CONTEXT_CLOZE' as const, secondaryPrompt: 'đi' };
  const verb = { ...feedback, correctAnswer: 'went', baseTerm: 'go', meaningVi: undefined };
  assert.equal(resolveOptionDisplay(cloze, verb.correctAnswer), 'went');
  assert.equal(resolvePracticeMeaning(cloze, verb), 'đi');
});
