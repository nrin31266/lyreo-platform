import type { PropsWithChildren } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { VocabularyGuessScreen } from '../vocabulary-guess-screen';
import { PracticeSessionCoordinator, type PracticeRecord } from '../practice-session-coordinator';
import { createPracticeApi } from '../practice-api';
import type { GuessSession } from '../practice-types';
import { clonePractice } from '../practice-types';
import type { GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { practiceIds as ids, practiceSession, practiceFeedback, practiceStart } from './practice-fixtures';
import { unit, pack, entry } from './study-fixtures';
const mockBack = jest.fn(), mockReplace = jest.fn(), mockDismiss = jest.fn(), mockDispatch = jest.fn(), mockAudio = jest.fn(), mockImage = jest.fn();
let mockCoordinator: PracticeSessionCoordinator, mockRecord: PracticeRecord | null = null, mockGranted = true;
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
jest.mock('expo-router', () => ({ useRouter: () => ({ back: mockBack, replace: mockReplace, canGoBack: () => true, dismissTo: mockDismiss }),
  useNavigation: () => ({ dispatch: mockDispatch }), useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]) }));
jest.mock('expo-router/react-navigation', () => ({ usePreventRemove: (prevent: boolean, callback: (value: unknown) => void) => { mockGuard = { prevent, callback }; } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT, i18n: { language: 'en' } }) }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/providers/AppThemeProvider', () => ({ useAppTheme: () => ({ colors: {} }), useOptionalAppTheme: () => ({ colors: {} }) }));
jest.mock('@/components/ui/dialog', () => ({ Dialog: ({ open, title, children, footer }: PropsWithChildren<{ open: boolean; title: string; footer: React.ReactNode }>) => { const NativeText = require('react-native').Text; return open ? <><NativeText>{title}</NativeText>{children}{footer}</> : null; } }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ isLoading: false, isError: false, getFeature: () => ({ granted: mockGranted }) }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('../use-vocabulary-audio', () => ({ useVocabularyAudio: (...args: unknown[]) => { mockAudio(...args); return { toggle: jest.fn(), stop: jest.fn(), isLoading: false, error: null }; } }));
jest.mock('@/media/auth-image', () => ({ AuthImage: (props: unknown) => { mockImage(props); return null; } }));
const launch = { kind: 'CREATE' as const, input: practiceStart };
const clients: QueryClient[] = [];
beforeEach(() => { jest.clearAllMocks(); mockRecord = null; mockGranted = true; });
afterEach(() => clients.splice(0).forEach(c => c.clear()));
function apiHarness() {
  let server = practiceSession(); server.createdAt = new Date().toISOString(); server.expiresAt = new Date(Date.now() + 86400000).toISOString();
  let saved = false, hints = new Map<string, unknown>();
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
      const input = JSON.parse(init!.body!); if (input.revision !== server.revision) throw new ApiError({ kind: 'conflict', status: 409, code: 'STALE_REVISION' });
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
  mockCoordinator = new PracticeSessionCoordinator(ids.learner, 'http://local', { read: async () => mockRecord, write: async v => { mockRecord = clonePractice(v); } }, createPracticeApi(client), () => ids.key);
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
  expect(view.queryByText(/Answer: apple/)).toBeNull(); expect(view.getByText('*****')).toBeTruthy();
  expect(mockAudio).not.toHaveBeenCalled();
  const creates = h.request.mock.calls.filter(([p]) => p.endsWith('/sessions')); expect(creates).toHaveLength(1);
  expect(JSON.parse(creates[0][1]!.body!)).toEqual({ mode: 'GUESS_WORD', limit: 1 });
  expect(creates[0][1]!.idempotencyKey).toBe(ids.key);
  const before = h.request.mock.calls.filter(([p]) => p === `/api/v1/vocabulary/units/${ids.unit}`).length;
  await fireEvent.changeText(view.getByLabelText('Your answer'), "long multi-word's-answer");
  expect(h.request.mock.calls.filter(([p]) => p.endsWith('/check'))).toHaveLength(0);
  expect(h.request.mock.calls.filter(([p]) => p === `/api/v1/vocabulary/units/${ids.unit}`)).toHaveLength(before);
  await view.unmount();
});
it('hint preserves the draft and check locks the input only after confirmed server feedback', async () => {
  const h = apiHarness(), { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'apple');
  await fireEvent.press(view.getByRole('button', { name: 'Reveal a letter' }));
  await waitFor(() => expect(view.getByText('a****')).toBeTruthy());
  expect(view.getByDisplayValue('apple')).toBeTruthy(); expect(h.server().revision).toBe(1);
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.getByLabelText('Your answer')).toHaveProp('editable', false);
  expect(view.queryByRole('button', { name: 'Reveal a letter' })).toBeNull(); expect(mockAudio).not.toHaveBeenCalled();
  await view.unmount();
});
it('asks before give-up and displays the server answer as given up, never correct', async () => {
  apiHarness(); const { view } = await start(); await fireEvent.press(view.getByRole('button', { name: 'Give up' }));
  expect(view.queryByText('Answer: apple')).toBeNull();
  await fireEvent.press(view.getAllByRole('button', { name: 'Give up' }).at(-1)!);
  await waitFor(() => expect(view.getByText('Given up')).toBeTruthy()); expect(view.getByText('Answer: apple')).toBeTruthy(); await view.unmount();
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
  await fireEvent.press(view.getByRole('button', { name: 'Choose a meaning to save · pronunciation' }));
  await waitFor(() => expect(view.getAllByRole('button', { name: 'Save word' })).toHaveLength(2));
  await fireEvent.press(view.getAllByRole('button', { name: 'Save word' })[1]);
  await waitFor(() => expect(view.getAllByRole('button', { name: 'Saved' }).length).toBeGreaterThan(0));
  const saves = h.request.mock.calls.filter(([p]) => p.endsWith('/saved-items')); expect(saves).toHaveLength(1);
  expect(JSON.parse(saves[0][1]!.body!)).toMatchObject({ sourceEntryId: ids.entry, sourceContextId: ids.unit, sourceRevision: 7, senseIndex: 1 });
  expect(JSON.parse(saves[0][1]!.body!).lexiconSenseId).toBeUndefined();
  await fireEvent.press(view.getByRole('button', { name: 'Close meanings' }));
  await fireEvent.press(view.getByRole('button', { name: 'Choose a meaning to save · pronunciation' }));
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
it('reopens checked feedback through GET without another check or source detail before user action', async () => {
  const h = apiHarness(), first = await start();
  await fireEvent.changeText(first.view.getByLabelText('Your answer'), 'apple');
  await fireEvent.press(first.view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(first.view.getByText('Answer: apple')).toBeTruthy()); await first.view.unmount();
  h.request.mockClear();
  const { view } = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit }, false);
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.getByLabelText('Your answer')).toHaveProp('editable', false);
  expect(h.request.mock.calls.some(([p]) => p.endsWith('/check') || p === `/api/v1/vocabulary/units/${ids.unit}`)).toBe(false); await view.unmount();
});
it('an incomplete resumed Curriculum session never renders gameplay or claims completion', async () => {
  apiHarness();
  const { view } = await open({ kind: 'RESUME', sessionId: ids.session, unitId: ids.unit,
    curriculumContext: { pathId: ids.pack, itemId: ids.key, contentType: 'VOCABULARY_REVIEW', config: { entryIds: [ids.other] } } }, false);
  await waitFor(() => expect(view.getByText(mockT('guessWord.errors.incomplete'))).toBeTruthy());
  expect(view.queryByLabelText('Your answer')).toBeNull(); await view.unmount();
});

it('a remote confirmed check replaces the locked display with the server answer after explicit conflict recovery', async () => {
  const h = apiHarness(), { view } = await start();
  await fireEvent.changeText(view.getByLabelText('Your answer'), 'my old draft');
  h.server().questions[0].checked = true; h.server().revision++;
  h.server().answers[ids.question] = 'apple'; h.server().checkedFeedback = [practiceFeedback()];
  await fireEvent.press(view.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(view.getByRole('button', { name: 'Reload and acknowledge rejection' })).toBeTruthy());
  await fireEvent.press(view.getByRole('button', { name: 'Reload and acknowledge rejection' }));
  await waitFor(() => expect(view.getByText('Answer: apple')).toBeTruthy());
  expect(view.getByLabelText('Your answer')).toHaveProp('value', 'apple');
  expect(view.getByLabelText('Your answer')).toHaveProp('editable', false);
  await view.unmount();
});
