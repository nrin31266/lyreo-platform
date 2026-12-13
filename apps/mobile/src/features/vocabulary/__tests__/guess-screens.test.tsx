import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { GuessSummary } from '../components/guess-summary';
import { VocabularyGuessScreen } from '../vocabulary-guess-screen';
import { PracticeSessionCoordinator, type PracticeRecord } from '../practice-session-coordinator';
import { createPracticeApi } from '../practice-api';
import type { GuessSession } from '../practice-types';
import { clonePractice } from '../practice-types';
import type { GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { practiceIds as ids, practiceSession, practiceFeedback, practiceStart } from './practice-fixtures';
import { unit, pack, entry } from './study-fixtures';
const mockCanGoBack = jest.fn(() => true);
const mockBack = jest.fn(), mockReplace = jest.fn(), mockDismiss = jest.fn(), mockDispatch = jest.fn(), mockAudio = jest.fn(), mockPronunciation = jest.fn(), mockImage = jest.fn();
let mockCoordinator: PracticeSessionCoordinator, mockRecord: PracticeRecord | null = null, mockGranted = true, mockAudioReady = true;
let mockGuard: { prevent: boolean; callback: (value: unknown) => void };
const mockT = (key: string, args?: Record<string, unknown>): string => {
  if (key === 'guessWord.hintsLeft' || key === 'guessWord.hintsUsed') key += args?.count === 1 ? '_one' : '_other';
  const value = key.split('.').reduce((node: any, part: string) => node?.[part], require('@lyreo/i18n').mobileI18nResources.en.mobile) ?? key;
  return typeof value === 'string' ? value.replace(/{{(\w+)}}/g, (_: string, name: string) => String(args?.[name] ?? '')) : key;
};
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'http://local' }) }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => ({ status: 'ready', me: { id: '10000000-0000-4000-8000-000000000001' } }) }));
jest.mock('../practice-session-store', () => ({ getPracticeCoordinator: () => mockCoordinator }));
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: mockCanGoBack, dismissTo: mockDismiss }),
  useNavigation: () => ({ dispatch: mockDispatch }), useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]) }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: (prevent: boolean, callback: (value: unknown) => void) => { mockGuard = { prevent, callback }; } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
jest.mock('@/components/ui/dialog', () => ({ Dialog: ({ open, title, children, footer }: PropsWithChildren<{ open: boolean; title: string; footer: React.ReactNode }>) => { const NativeText = require('react-native').Text; return open ? <><NativeText>{title}</NativeText>{children}{footer}</> : null; } }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isLoading: false, isError: false, getFeature: () => ({ granted: mockGranted }) }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('../use-vocabulary-audio', () => ({ useVocabularyAudio: (...args: unknown[]) => { mockAudio(...args); return { canPlay: mockAudioReady, playPronunciation: mockPronunciation, toggle: jest.fn(), stop: jest.fn(), isLoading: false, error: null }; } }));
jest.mock('@/media/auth-image', () => ({ AuthImage: (props: unknown) => { mockImage(props); return null; } }));
const launch = { kind: 'CREATE' as const, input: practiceStart };
const clients: QueryClient[] = [];
beforeEach(() => { jest.clearAllMocks(); mockRecord = null; mockGranted = true; mockAudioReady = true; });
afterEach(() => clients.splice(0).forEach(c => c.clear()));
function apiHarness(retry = false) {
  let server = practiceSession(retry); server.createdAt = new Date().toISOString(); server.expiresAt = new Date(Date.now() + 86400000).toISOString();
  let saved = false, hints = new Map<string, unknown>();
  const checks = new Map<string, unknown>(); let serial = 0;
  const source = { ...unit(), id: ids.unit, packId: ids.pack, entries: [entry({ id: ids.entry, imageId: null, imageUrl: null,
    ukAudioId: null, usAudioId: null, ukAudioUrl: null, usAudioUrl: null,
    content: { ...entry().content, senses: [{ pos: 'n', meaningVi: 'quả táo', definitionEn: 'a fruit' }, { pos: 'n', meaningVi: 'cây táo', definitionEn: 'an apple tree' }] } })] };
  const request = jest.fn(async (path: string, init?: { body?: string; idempotencyKey?: string }) => {
    if (path.endsWith('/saved-items/status')) return { statuses: JSON.parse(init!.body!).targets.map((target: unknown) => ({ target, saved, cardId: saved ? ids.other : null })) };
    if (path.endsWith('/saved-items')) { saved = true; return { id: ids.other }; }
    if (path === `/api/v1/vocabulary/units/${ids.unit}`) return clonePractice(source);
    if (path === `/api/v1/vocabulary/packs/${ids.pack}`) return { pack: { ...pack, id: ids.pack }, units: [], modeAvailability: source.modeAvailability, attribution: null };
    if (path === `/api/v1/vocabulary/packs/${ids.pack}/sessions`) server.unitId = null;
    if (path.endsWith('/hint')) {
      if (hints.has(init!.idempotencyKey!)) return hints.get(init!.idempotencyKey!);
      const q = server.questions[0]; q.hintsUsed++; q.hintsRemaining--; q.revealedPositions = [0]; q.maskedTerm = 'a****';
      const result = { questionId: q.id, maskedTerm: q.maskedTerm, revealedPositions: q.revealedPositions, hintsUsed: q.hintsUsed, hintsRemaining: q.hintsRemaining };
      hints.set(init!.idempotencyKey!, result); return clonePractice(result);
    }
    if (path.endsWith('/check')) {
      const input = JSON.parse(init!.body!);
      if (retry && checks.has(init!.idempotencyKey!)) return clonePractice(checks.get(init!.idempotencyKey!)!);
      if (input.revision !== server.revision) throw new ApiError({ kind: 'conflict', status: 409, code: 'STALE_REVISION' });
      if (retry) {
        const q = server.questions[0], correct = !input.giveUp && input.answer === 'apple';
        if (!input.giveUp) {
          q.attemptCount!++; q.wrongAttemptCount! += correct ? 0 : 1;
          if (q.attemptCount === 1) { q.firstAttemptCorrect = correct; q.firstAttemptHints = q.hintsUsed; }
          server.answers[q.id] = input.answer;
        } else delete server.answers[q.id];
        q.checked = correct || input.giveUp; q.gaveUp = input.giveUp; q.latestAttemptId = init!.idempotencyKey!; server.revision++;
        const f = { ...practiceFeedback(), learnerAnswer: input.giveUp ? null : input.answer, gaveUp: input.giveUp, correct, hintsUsed: q.hintsUsed };
        if (q.checked) server.checkedFeedback = [f];
        const result = { ...f, revision: server.revision, retryAllowed: !q.checked, attemptId: q.latestAttemptId,
          attemptCount: q.attemptCount, wrongAttemptCount: q.wrongAttemptCount, firstAttemptCorrect: q.firstAttemptCorrect, firstAttemptHints: q.firstAttemptHints };
        if (!q.checked) { delete (result as Partial<typeof result>).baseTerm; delete (result as Partial<typeof result>).correctAnswer; }
        checks.set(init!.idempotencyKey!, result); return result;
      }
      const q = server.questions[0]; q.checked = true; q.gaveUp = input.giveUp; server.revision++;
      if (!input.giveUp) server.answers[q.id] = input.answer;
      const f = { ...practiceFeedback(), learnerAnswer: input.giveUp ? null : input.answer, gaveUp: input.giveUp, correct: !input.giveUp && input.answer === 'apple', hintsUsed: q.hintsUsed };
      server.checkedFeedback = [f]; return { ...f, revision: server.revision };
    }
    if (path.endsWith('/submit')) {
      server.status = 'SUBMITTED'; server.revision++; server.submittedAt = new Date().toISOString();
      const f = server.checkedFeedback[0] ?? { ...practiceFeedback(), learnerAnswer: null, correct: false };
      server.result = { totalCount: 1, correctCount: f.correct ? 1 : 0, accuracyPercent: f.correct ? 100 : 0, questions: [f] };
    }
    return clonePractice(server);
  });
  const client = { request: request as never };
  jest.mocked(useApiClient).mockReturnValue(client);
  mockCoordinator = new PracticeSessionCoordinator(ids.learner, 'http://local', { read: async () => mockRecord, write: async v => { mockRecord = clonePractice(v); } }, createPracticeApi(client), () => serial++ === 0 ? ids.key : `90000000-0000-4000-8000-${String(serial).padStart(12, '0')}`);
  return { request, source, server: () => server, setServer: (s: GuessSession) => { server = s; } };
}
async function open(options: GuessLaunch = launch, expectSetup = true) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } }); clients.push(cache);
  const view = await render(<SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}><QueryClientProvider client={cache}><VocabularyGuessScreen launch={options} /></QueryClientProvider></SafeAreaProvider>);
  if (expectSetup) await waitFor(() => expect(view.getByRole('button', { name: 'Start guessing' })).toBeTruthy());
  return { view, cache };
}
async function start() {
  const value = await open(); await fireEvent.press(value.view.getByRole('button', { name: 'Start guessing' }));
  await waitFor(() => expect(value.view.getByLabelText('Your answer')).toBeTruthy()); return value;
}
it('uses real create scope/limit and exposes no answer, source detail or pronunciation before reveal', async () => {
  const h = apiHarness(), { view } = await start();
  expect(view.queryByText(/Answer: apple/)).toBeNull(); expect(view.getByLabelText('Word clue: *****')).toBeTruthy();
  expect(mockAudio).not.toHaveBeenCalled();
  const creates = h.request.mock.calls.filter(([p]) => p.endsWith('/sessions')); expect(creates).toHaveLength(1);
  expect(JSON.parse(creates[0][1]!.body!)).toEqual({ mode: 'GUESS_WORD', interactionVersion: 2, limit: 1 });
  expect(creates[0][1]!.idempotencyKey).toBe(ids.key);
  const before = h.request.mock.calls.filter(([p]) => p === `/api/v1/vocabulary/units/${ids.unit}`).length;
  await fireEvent.changeText(view.getByLabelText('Your answer'), "long multi-word's-answer");
  expect(h.request.mock.calls.filter(([p]) => p.endsWith('/check'))).toHaveLength(0);
  expect(h.request.mock.calls.filter(([p]) => p === `/api/v1/vocabulary/units/${ids.unit}`)).toHaveLength(before);
  await view.unmount();
});
it('hint preserves the draft and confirmed feedback replaces the input', async () => {
  const h = apiHarness(), { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple');
  await fireEvent.press(view.getByRole('button', { name: 'Reveal a letter' }));
  await waitFor(() => expect(view.getByLabelText('Word clue: a****')).toBeTruthy());
  expect(view.getByDisplayValue('apple')).toBeTruthy(); expect(h.server().revision).toBe(1);
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.queryByLabelText('Your answer')).toBeNull();
  expect(view.queryByRole('button', { name: 'Reveal a letter' })).toBeNull();
  await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1));
  await view.unmount();
});
it('gives up immediately without blocking dialog and renders inline SRS rating bar that posts review', async () => {
  const h = apiHarness();
  const base = h.request.getMockImplementation()!;
  h.request.mockImplementation(async (...args) => {
    if (args[0].includes('/flashcard-review')) {
      return { id: ids.entry, reviewCount: 1 };
    }
    return base(...args);
  });
  const { view } = await start();
  await waitFor(() => expect(h.request.mock.calls.some(([p]) => p === `/api/v1/vocabulary/packs/${ids.pack}`)).toBe(true));
  await fireEvent.press(view.getByRole('button', { name: 'Give up' }));
  await waitFor(() => expect(view.getByText('Given up')).toBeTruthy());
  expect(view.getByText('Answer: apple')).toBeTruthy();
  await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1));
  expect(view.getByRole('button', { name: 'Again, 1m' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Hard, 6h' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Good, 1d' })).toBeTruthy();
  expect(view.getByRole('button', { name: 'Easy, 3d' })).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'Good, 1d' }));
  await waitFor(() => expect(h.request.mock.calls.some(([p]) => p.includes('/flashcard-review'))).toBe(true));
  expect(view.getByText(mockT('vocabularyFlashcards.srsRatingRecorded'))).toBeTruthy();
  await view.unmount();
});
it('lost hint response stays pending and recovery reuses the same key without revealing or consuming twice', async () => {
  const h = apiHarness(), base = h.request.getMockImplementation()!; let lost = true;
  h.request.mockImplementation(async (...args) => { const value = await base(...args); if (args[0].endsWith('/hint') && lost) { lost = false; throw new ApiError({ kind: 'timeout' }); } return value; });
  const { view } = await start(); await fireEvent.press(view.getByRole('button', { name: 'Reveal a letter' }));
  await waitFor(() => expect(view.getByRole('button', { name: 'Verify pending operation' })).toBeTruthy());
  expect(view.queryByText('Answer: apple')).toBeNull();
  expect(view.getByLabelText('Your answer')).toHaveProp('editable', true);
  await fireEvent.press(view.getByRole('button', { name: 'Verify pending operation' }));
  await waitFor(() => expect(view.queryByText(/An operation needs verification/)).toBeNull());
  expect(h.server().questions[0].hintsUsed).toBe(1);
  const hints = h.request.mock.calls.filter(([p]) => p.endsWith('/hint')); expect(hints).toHaveLength(2); expect(hints[0][1]?.idempotencyKey).toBe(hints[1][1]?.idempotencyKey);
  await view.unmount();
});
it('selects the real second sense, saves ENTRY_SENSE and reopens with server Saved state', async () => {
  const h = apiHarness(), { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'wrong'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.chooseSense') }));
  await waitFor(() => {
    const actions = view.getAllByRole('button', { name: 'Save word' });
    expect(actions).toHaveLength(2);
    expect(actions[1]).toBeEnabled();
  });
  await fireEvent.press(view.getAllByRole('button', { name: 'Save word' })[1]);
  await waitFor(() => expect(view.getAllByRole('button', { name: 'Saved' }).length).toBeGreaterThan(0));
  const saves = h.request.mock.calls.filter(([p]) => p.endsWith('/saved-items')); expect(saves).toHaveLength(1);
  expect(JSON.parse(saves[0][1]!.body!)).toMatchObject({ sourceEntryId: ids.entry, sourceContextId: ids.unit, sourceRevision: 7, senseIndex: 1 });
  expect(JSON.parse(saves[0][1]!.body!).lexiconSenseId).toBeUndefined();
  await fireEvent.press(view.getByRole('button', { name: 'Close meanings' }));
  await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.chooseSense') }));
  await waitFor(() => expect(view.getAllByRole('button', { name: 'Saved' }).length).toBeGreaterThan(0));
  await view.unmount();
});
it('confirms unanswered submission and renders only the actual server summary', async () => {
  const h = apiHarness(), { view, cache } = await start(); const invalidate = jest.spyOn(cache, 'invalidateQueries');
  await fireEvent.press(view.getByRole('button', { name: 'Finish session' }));
  expect(h.request.mock.calls.filter(([p]) => p.endsWith('/submit'))).toHaveLength(0);
  await fireEvent.press(view.getAllByRole('button', { name: 'Finish session' }).at(-1)!);
  await waitFor(() => expect(view.getByText('Session complete')).toBeTruthy());
  expect(view.getByText('0% accuracy')).toBeTruthy(); expect(view.getAllByText('Unanswered').length).toBeGreaterThan(0);
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['curriculum'] }); await view.unmount();
});

it('can move past an unchecked guess without creating a check request', async () => {
  const h = apiHarness(true);
  h.server().questions.push({ ...h.server().questions[0], id: ids.other, prompt: 'quả lê' });
  const { view } = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit }, false);
  await fireEvent.press(await view.findByRole('button', { name: mockT('guessWord.next') }));
  expect(await view.findByText('quả lê')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Finish session' })).toBeTruthy();
  expect(h.request.mock.calls.some(([path]) => path.endsWith('/check'))).toBe(false);
  await view.unmount();
});
it('blocks new Plus creation after access is revoked while retaining the pending journal', async () => {
  const h = apiHarness(), base = h.request.getMockImplementation()!;
  h.request.mockImplementation(async (...args) => { const value = await base(...args); if (args[0] === `/api/v1/vocabulary/units/${ids.unit}`) return { ...(value as object), accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' }; return value; });
  mockGranted = false;
  const cache = new QueryClient(); clients.push(cache);
  const view = await render(<QueryClientProvider client={cache}><VocabularyGuessScreen launch={launch} /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText(mockT('vocabularyStudy.errors.access'))).toBeTruthy());
  expect(view.queryByRole('button', { name: 'Start guessing' })).toBeNull();
  expect(h.request.mock.calls.some(([p]) => p.endsWith('/sessions'))).toBe(false); await view.unmount();
});

it('supports Pack scope and confirms a typed limit only when Start is pressed', async () => {
  const h = apiHarness(), { view } = await open({ kind: 'CREATE', input: { scope: { type: 'PACK', id: ids.pack }, limit: 2 } });
  await fireEvent.changeText(view.getByLabelText('Number of questions'), '1');
  expect(h.request.mock.calls.some(([p]) => p.endsWith('/sessions'))).toBe(false);
  await fireEvent.press(view.getByRole('button', { name: 'Start guessing' }));
  await waitFor(() => expect(view.getByLabelText('Your answer')).toBeTruthy());
  const create = h.request.mock.calls.find(([p]) => p.endsWith('/sessions'))!;
  expect(create[0]).toBe(`/api/v1/vocabulary/packs/${ids.pack}/sessions`);
  expect(JSON.parse(create[1]!.body!).limit).toBe(1); await view.unmount();
});
it('zero availability cannot create a session', async () => {
  const h = apiHarness(); h.source.modeAvailability = { ...h.source.modeAvailability, GUESS_WORD: 0 };
  const { view } = await open(launch, false);
  await waitFor(() => expect(view.getByText(mockT('vocabularyStudy.noEligibleQuestions'))).toBeTruthy());
  expect(view.queryByRole('button', { name: 'Start guessing' })).toBeNull();
  expect(h.request.mock.calls.some(([p]) => p.endsWith('/sessions'))).toBe(false); await view.unmount();
});
it('pending creation removes the Start action until its confirmed response', async () => {
  const h = apiHarness(), base = h.request.getMockImplementation()!;
  let release!: () => void;
  h.request.mockImplementation(async (...args) => {
    if (args[0].endsWith('/sessions')) await new Promise<void>(resolve => { release = resolve; });
    return base(...args);
  });
  const { view } = await open();
  await fireEvent.press(view.getByRole('button', { name: 'Start guessing' }));
  await waitFor(() => expect(view.queryByRole('button', { name: 'Start guessing' })).toBeNull());
  await act(async () => { release(); });
  await waitFor(() => expect(view.getByLabelText('Your answer')).toBeTruthy());
  expect(h.request.mock.calls.filter(([p]) => p.endsWith('/sessions'))).toHaveLength(1); await view.unmount();
});
it('reopens checked feedback through GET without another Check or replayed autoplay', async () => {
  const h = apiHarness(), first = await start();
  await fireEvent.changeText(first.view.getByLabelText('Your answer'), 'apple');
  await fireEvent.press(first.view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(first.view.getByText('Answer: apple')).toBeTruthy());
  await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1)); await first.view.unmount();
  h.request.mockClear();
  const { view } = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit }, false);
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.queryByLabelText('Your answer')).toBeNull();
  expect(h.request.mock.calls.some(([p]) => p.endsWith('/check'))).toBe(false);
  expect(mockPronunciation).toHaveBeenCalledTimes(1); await view.unmount();
});
it('an incomplete resumed Curriculum session never renders gameplay or claims completion', async () => {
  apiHarness();
  const { view } = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit,
    curriculumContext: { pathId: ids.pack, itemId: ids.key, contentType: 'VOCABULARY_REVIEW', config: { entryIds: [ids.other] } } }, false);
  await waitFor(() => expect(view.getByText(mockT('guessWord.errors.incomplete'))).toBeTruthy());
  expect(view.queryByLabelText('Your answer')).toBeNull(); await view.unmount();
});

it('a remote confirmed check replaces the draft with the server answer after explicit conflict recovery', async () => {
  const h = apiHarness(), { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'my old draft');
  h.server().questions[0].checked = true; h.server().revision++;
  h.server().answers[ids.question] = 'apple'; h.server().checkedFeedback = [practiceFeedback()];
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByRole('button', { name: 'Reload and acknowledge rejection' })).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'Reload and acknowledge rejection' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.queryByLabelText('Your answer')).toBeNull();
  expect(view.queryByText('my old draft')).toBeNull();
  await view.unmount();
});

it('reveal autoplay is once per correct intent, not source toggles, refetch or reopened feedback', async () => {
 apiHarness(); const { view } = await start();
 expect(mockPronunciation).not.toHaveBeenCalled();
 await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1));
 await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.chooseSense') }));
 await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.closeSource') }));
 expect(mockPronunciation).toHaveBeenCalledTimes(1); await view.unmount();
 const resumed = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit }, false);
 await waitFor(() => expect(resumed.view.getByText('Answer: apple')).toBeTruthy());
 expect(mockPronunciation).toHaveBeenCalledTimes(1); await resumed.view.unmount();
});
it('wrong checks retain the current server contract but never autoplay; a changed source term cannot autoplay a different word', async () => {
 apiHarness(); const { view } = await start();
 await fireEvent.changeText(view.getByLabelText('Your answer'), 'wrong'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy()); expect(mockPronunciation).not.toHaveBeenCalled(); await view.unmount();
 const changed = apiHarness(); changed.source.entries[0].term = 'different'; const next = await start();
 await fireEvent.changeText(next.view.getByLabelText('Your answer'), 'apple'); await fireEvent.press(next.view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(next.view.getByText('Answer: apple')).toBeTruthy());
 await waitFor(() => expect(mockAudio).toHaveBeenCalled()); expect(mockPronunciation).not.toHaveBeenCalled(); await next.view.unmount();
});

it('a lost correct response autoplays once only after confirmed recovery, without another Check', async () => {
 const h = apiHarness(), base = h.request.getMockImplementation()!; let lost = true;
 h.request.mockImplementation(async (...args) => {
  const result = await base(...args);
  if (args[0].endsWith('/check') && lost) { lost = false; throw new ApiError({ kind: 'timeout' }); }
  return result;
 });
 const { view } = await start(); await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple');
 await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(view.getByRole('button', { name: mockT('guessWord.recover') })).toBeTruthy()); expect(mockPronunciation).not.toHaveBeenCalled();
 await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.recover') }));
 await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1));
 expect(h.request.mock.calls.filter(([path]) => path.endsWith('/check'))).toHaveLength(1); await view.unmount();
});
it('current media entitlement blocks post-reveal autoplay without blocking text feedback', async () => {
 const h = apiHarness(), base = h.request.getMockImplementation()!; mockGranted = false;
 h.request.mockImplementation(async (...args) => args[0] === `/api/v1/vocabulary/packs/${ids.pack}`
  ? { pack: { ...pack, id: ids.pack, accessMode: 'FEATURE', requiredFeatureKey: 'vocabulary.plus-packs' }, units: [], modeAvailability: h.source.modeAvailability, attribution: null }
  : base(...args));
 const { view } = await start(); await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy()); expect(mockPronunciation).not.toHaveBeenCalled(); await view.unmount();
});

it('does not consume a reveal intent until the native focus guard becomes ready', async () => {
 apiHarness(); mockAudioReady = false; const { view } = await start();
 await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
 await waitFor(() => expect(mockAudio).toHaveBeenCalled()); expect(mockPronunciation).not.toHaveBeenCalled();
 mockAudioReady = true; await fireEvent.press(view.getByRole('button', { name: mockT('guessWord.chooseSense') }));
 await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1)); await view.unmount();
});

it('retry keeps input identity/draft open after repeated wrong Checks, Hint, then terminal autoplay once', async () => {
  const h = apiHarness(true), { view } = await start();
  const input = view.getByLabelText('Your answer');
  await fireEvent.changeText(input, 'wrong'); await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(h.server().questions[0].attemptCount).toBe(1));
  await waitFor(() => expect(view.getByText('Not quite. Edit your answer and try again.')).toBeTruthy());
  expect(view.getByLabelText('Your answer')).toHaveProp('editable', true);
  expect(view.getByLabelText('Your answer')).toHaveProp('submitBehavior', 'submit');
  expect(view.getByDisplayValue('wrong')).toBeTruthy(); expect(view.queryByText('Answer: apple')).toBeNull();
  expect(mockPronunciation).not.toHaveBeenCalled(); expect(mockAudio).not.toHaveBeenCalled();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'still wrong');
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(h.server().questions[0].attemptCount).toBe(2));
  await waitFor(() => expect(view.getByRole('button', { name: 'Reveal a letter' })).toBeEnabled());
  await fireEvent.press(view.getByRole('button', { name: 'Reveal a letter' }));
  await waitFor(() => expect(view.getByLabelText('Word clue: a****')).toBeTruthy());
  expect(view.getByDisplayValue('still wrong')).toBeTruthy(); expect(h.server().questions[0].attemptCount).toBe(2);
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple');
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(h.server().questions[0].attemptCount).toBe(3); expect(h.server().questions[0].wrongAttemptCount).toBe(2);
  expect(h.server().questions[0].firstAttemptCorrect).toBe(false);
  await waitFor(() => expect(mockPronunciation).toHaveBeenCalledTimes(1));
  const checkCalls = h.request.mock.calls.filter(([path]) => path.endsWith('/check'));
  expect(new Set(checkCalls.map(([, init]) => init!.idempotencyKey)).size).toBe(3);
  await view.unmount();
});
it('wrong retry survives remount without answer disclosure or audio; lost response recovers the same key', async () => {
  const h = apiHarness(true), base = h.request.getMockImplementation()!; let lost = true;
  h.request.mockImplementation(async (...args) => { const result = await base(...args); if (args[0].endsWith('/check') && lost) { lost = false; throw new ApiError({ kind: 'timeout' }); } return result; });
  const first = await start(); await fireEvent.changeText(first.view.getByLabelText('Your answer'), 'wrong');
  await fireEvent.press(first.view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(first.view.getByRole('button', { name: 'Verify pending operation' })).toBeTruthy());
  await first.view.unmount(); const { view } = await open(launch, false);
  await waitFor(() => expect(view.getByRole('button', { name: 'Verify pending operation' })).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'Verify pending operation' }));
  await waitFor(() => expect(view.queryByRole('button', { name: 'Verify pending operation' })).toBeNull());
  expect(view.getByDisplayValue('wrong')).toBeTruthy(); expect(h.server().questions[0].attemptCount).toBe(1);
  expect(view.queryByText('Answer: apple')).toBeNull(); expect(mockPronunciation).not.toHaveBeenCalled();
  const calls = h.request.mock.calls.filter(([path]) => path.endsWith('/check'));
  expect(calls).toHaveLength(2); expect(calls[0][1]!.idempotencyKey).toBe(calls[1][1]!.idempotencyKey);
  await view.unmount();
});

it('retry summary separates first versus eventual accuracy and keeps secondary counts in an accessible disclosure', async () => {
  const session = practiceSession(true), q = session.questions[0];
  session.status = 'SUBMITTED'; session.submittedAt = new Date().toISOString();
  q.checked = true; q.attemptCount = 2; q.wrongAttemptCount = 1; q.firstAttemptCorrect = false; q.firstAttemptHints = 0;
  session.result = { correctCount: 1, totalCount: 1, accuracyPercent: 100, questions: [practiceFeedback()],
    retryStats: { firstAttemptCorrectCount: 0, firstAttemptAccuracyPercent: 0, correctAfterRetryCount: 1,
      gaveUpCount: 0, unfinishedCount: 0, completedCount: 1, unassistedFirstCorrectCount: 0,
      attemptCount: 2, wrongAttemptCount: 1, hintsUsed: 0 } };
  const onNew = jest.fn(), onBack = jest.fn();
  const view = await render(<GuessSummary session={session} onNew={onNew} onBack={onBack} audioAllowed={false} />);
  expect(view.getByText('First-attempt accuracy: 0%')).toBeTruthy();
  expect(view.getByText('Eventually correct: 1 / 1')).toBeTruthy();
  expect(view.getByRole('button', { name: 'New session' })).toBeTruthy();
  expect(view.queryByText('Answer attempts')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: 'Session details' }));
  expect(view.getByText('Answer attempts')).toBeTruthy();
  expect(view.getByText('First try, no hints')).toBeTruthy();
  expect(mockPronunciation).not.toHaveBeenCalled();
  await fireEvent.press(view.getByRole('button', { name: 'New session' })); expect(onNew).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it('shows typed letters and warns about length while keeping Check available', async () => {
  apiHarness();
  const { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'abcdef');
  expect(view.getByText('This word has 5 letters or digits.')).toBeTruthy();
  expect(view.getByText('a')).toBeTruthy();
  expect(view.getByRole('button', { name: 'Check answer' })).toBeEnabled();
  await view.unmount();
});

it('keeps the path as the cold-start fallback after switching to guess mode', async () => {
  apiHarness();
  const { view } = await open({ ...launch,
    curriculumContext: { pathId: ids.pack, itemId: ids.key, contentType: 'VOCABULARY_REVIEW' },
  });
  mockCanGoBack.mockReturnValueOnce(false);
  await fireEvent.press(view.getByText(mockT('lexicon.back')));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/(app)/curriculum/[pathId]', params: { pathId: ids.pack } });
  await view.unmount();
});
