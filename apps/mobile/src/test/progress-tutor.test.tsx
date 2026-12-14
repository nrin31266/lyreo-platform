import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren } from 'react';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { useCoreResource } from '@/api/use-core-resource';
import { TutorThread } from '@/features/chat/tutor-thread';
import { LearnerProgress } from '@/features/progress/learner-progress';

const mockPush = jest.fn();
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/api/use-core-resource', () => ({ useCoreResource: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => ({ useOptionalAppTheme: () => undefined }));
jest.mock('@/features/account/learner-gate', () => ({ useOptionalLearnerGate: () => undefined }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('expo-router', () => ({ useFocusEffect: jest.fn(), useRouter: () => ({ push: mockPush }) }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: { seconds?: number; quota?: number }) => {
      const number = params?.seconds ?? params?.quota;
      return number == null ? key : key + ':' + number;
    },
    i18n: { resolvedLanguage: 'vi' },
  }),
}));

afterEach(() => {
  jest.useRealTimers();
  jest.clearAllMocks();
});

it('initially mounts only the three highest ranked weaknesses, without hiding any of the seven skills', async () => {
  const weaknesses = Array.from({ length: 50 }, (_, i) => ({
    weaknessType: 'LESSON_ACTIVITY', weaknessKey: String(i), label: 'Focus ' + i, severity: 100 - i, sampleCount: 2,
  }));
  jest.mocked(useApiClient).mockReturnValue({ request: jest.fn() });
  jest.mocked(useCoreResource).mockReturnValue({
    resource: { status: 'ready', data: { hasHistory: true, week: { activeDays: 2 }, skills: [], weaknesses } },
    reload: jest.fn(),
  });
  const view = await render(<LearnerProgress />);
  expect(view.getAllByRole('button', { name: /progress\.practiceNamedSkill/ })).toHaveLength(3);
  expect(view.getAllByText('progress.noSkillSamples')).toHaveLength(7);
  await fireEvent.press(view.getByText('progress.moreWeaknesses'));
  expect(view.getAllByRole('button', { name: /progress\.practiceNamedSkill/ })).toHaveLength(8);
  expect(view.queryByText('Focus 8')).toBeNull();
  await fireEvent.press(view.getByText('progress.collapseWeaknesses'));
  expect(view.getAllByRole('button', { name: /progress\.practiceNamedSkill/ })).toHaveLength(3);
});

it('distinguishes a real zero from missing scores and reports an unavailable drill in place', async () => {
  const request = jest.fn().mockResolvedValue({ items: [], hasMore: false });
  jest.mocked(useApiClient).mockReturnValue({ request });
  jest.mocked(useCoreResource).mockReturnValue({
    resource: { status: 'ready', data: {
      hasHistory: true, week: { activeDays: 2 },
      skills: [
        { skillCode: 'GENERAL', score: 100, sampleCount: 2 },
        { skillCode: 'TOEIC_READING', score: 0, sampleCount: 5 },
        { skillCode: 'LISTENING', score: 98, sampleCount: 0 },
        { skillCode: 'GRAMMAR', score: -1, sampleCount: 1 },
        { skillCode: 'VOCABULARY', score: 82, sampleCount: 30 },
      ],
      weaknesses: [{ weaknessType: 'TOEIC_PART', weaknessKey: '5', severity: 71, sampleCount: 4 }],
    } },
    reload: jest.fn(),
  });
  const view = await render(<LearnerProgress />);
  expect(view.getByRole('progressbar', { name: 'progress.toeicReading' }).props.accessibilityValue.now).toBe(0);
  expect(view.getByRole('progressbar', { name: 'progress.vocabulary' }).props.accessibilityValue.now).toBe(82);
  expect(view.queryByRole('progressbar', { name: 'progress.listening' })).toBeNull();
  expect(view.queryByRole('progressbar', { name: 'progress.grammar' })).toBeNull();
  expect(view.queryByRole('progressbar', { name: 'progress.general' })).toBeNull();
  expect(view.getByText('progress.watchSamples')).toBeTruthy();
  expect(view.getAllByText('progress.noSkillSamples')).toHaveLength(3);
  await fireEvent.press(view.getByRole('button', { name: /progress\.practiceNamedSkill/ }));
  expect(await view.findByText('progress.practiceUnavailable')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
});

it('keeps the draft and idempotency key across a chat cooldown; reconciles the stored reply only once', async () => {
  jest.useFakeTimers();
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  const attempts: string[] = [];
  const question = 'Explain this phrase.';
  const answer = 'It means to postpone.';
  const request = jest.fn().mockImplementation(async (path: string, init?: { idempotencyKey?: string }) => {
    if (path === '/api/v1/entitlements') return { entitlements: [] };
    if (path === '/api/v1/chat/ask') {
      attempts.push(init?.idempotencyKey ?? '');
      if (attempts.length === 1) throw new ApiError({ status: 429, kind: 'rateLimited', retryAfterSeconds: 5 });
      return { conversationId: 'topic', messageId: 'reply', answer, remainingQuota: 3 };
    }
    if (path === '/api/v1/chat/conversations/topic') return {
      messages: [{ id: 'ask', role: 'USER', content: question }, { id: 'reply', role: 'ASSISTANT', content: answer }],
    };
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const view = await render(<TutorThread />, { wrapper });
  await fireEvent.changeText(view.getByLabelText('chat.question'), question);
  const send = () => view.getByRole('button', { name: 'chat.send' });
  await fireEvent.press(send());
  await waitFor(() => expect(view.getByText('chat.retryIn:5')).toBeTruthy());
  expect(send()).toBeDisabled();
  expect(view.getByDisplayValue(question)).toBeTruthy();
  await act(async () => { jest.advanceTimersByTime(5000); });
  expect(send()).toBeEnabled();
  await fireEvent.press(send());
  await waitFor(() => expect(view.getByText(answer)).toBeTruthy());
  await waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/chat/conversations/topic', expect.anything()));
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toBeTruthy();
  expect(attempts[0]).toEqual(attempts[1]);
  expect(view.getAllByText(question)).toHaveLength(1);
  expect(view.getAllByText(answer)).toHaveLength(1);
  expect(view.getByText('chat.remaining:3')).toBeTruthy();
  await view.unmount();
  cache.clear();
});

it('renders rich Markdown bold spans, bullet lists, and tables in tutor replies', async () => {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } } });
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  const markdownReply = [
    '**borrow** = mượn — **lend** = cho mượn',
    '',
    '| Từ | Nghĩa |',
    '|---|---|',
    '| borrow | mượn |',
    '| lend | cho mượn |',
    '',
    '- I **borrowed** $50.',
  ].join('\n');
  const request = jest.fn().mockImplementation(async (path: string) => {
    if (path === '/api/v1/entitlements') return { entitlements: [] };
    if (path === '/api/v1/chat/conversations/topic-md') {
      return {
        conversation: { id: 'topic-md', title: 'Borrow vs lend' },
        messages: [
          { id: 'ask-md', role: 'USER', content: 'Phân biệt borrow và lend' },
          { id: 'reply-md', role: 'ASSISTANT', content: markdownReply },
        ],
      };
    }
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request });
  const view = await render(<TutorThread initialId="topic-md" />, { wrapper });
  expect(await view.findByText('cho mượn')).toBeTruthy();
  expect(view.getAllByText('borrow').length).toBeGreaterThanOrEqual(1);
  expect(view.queryByText(/\*\*borrow\*\*/)).toBeNull();
  expect(view.queryByText(/\|---\|/)).toBeNull();
  await view.unmount();
  cache.clear();
});
