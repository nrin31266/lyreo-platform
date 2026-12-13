import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { useApiClient } from '@/api/api-provider';
import { CurriculumListScreen, CurriculumPathScreen } from '../curriculum-screens';

const mockPush = jest.fn();
const mockPathId = '00000000-0000-4000-8000-000000000001';
const mockRoute = { push: mockPush, replace: jest.fn() };
let mockBlur: (() => void) | undefined;

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ getFeature: () => null }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({
  UpgradePromptSheet: ({ open }: { open: boolean }) => open ? 'Access options' : null,
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ pathId: mockPathId }),
  useRouter: () => mockRoute,
  useFocusEffect: (fn: () => () => void) => jest.requireActual('react').useEffect(() => {
    mockBlur = fn();
    return mockBlur;
  }, [fn]),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-image', () => ({ Image: 'ImageFixture' }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'dark', colors: getSemanticTheme('dark') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});

const pathUrl = '/api/v1/curriculum/paths/' + mockPathId;

function path(active: boolean) {
  return {
    id: mockPathId, name: 'Daily practice', level: 'B1', locked: false, coverUrl: null,
    enrollmentStatus: active ? 'ACTIVE' : null, completedRequiredItems: 0, totalRequiredItems: 1,
    sections: [{ id: 'section', title: 'Week one', items: [
      { id: 'item', contentType: 'LESSON', contentTitle: 'A short introduction', contentReferenceId: 'intro',
        progressStatus: active ? 'UNLOCKED' : 'LOCKED', required: true, config: {} },
      { id: 'extra', contentType: 'LESSON', contentTitle: 'Optional review', contentReferenceId: 'review',
        progressStatus: 'LOCKED', required: false, config: {} },
    ] }],
  };
}

function open(screen: ReactElement, request: (url: string, init?: RequestInit) => Promise<unknown>) {
  mockPush.mockClear();
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  return render(<QueryClientProvider client={cache}>{screen}</QueryClientProvider>);
}

it('lists active paths first, hides meaningless zero progress and opens the selected path', async () => {
  const view = await open(<CurriculumListScreen />, async () => [
    { ...path(false), id: 'new', name: 'New path', requiredItems: 3 },
    { ...path(true), requiredItems: 0 },
  ]);
  await view.findByText('Daily practice');
  expect(view.getAllByText(/Daily practice|New path/).map(el => el.props.children)).toEqual(['Daily practice', 'New path']);
  expect(view.queryByRole('progressbar')).toBeNull();
  await fireEvent.press(view.getByText('Daily practice'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/(app)/curriculum/[pathId]', params: { pathId: mockPathId } });
  await view.unmount();
});

it('uses the enrollment response immediately and refreshes an actionable item before entering it', async () => {
  let enrolled = false;
  const request = jest.fn(async (url: string, init?: RequestInit) => {
    if (url === pathUrl + '/enroll' && init?.method === 'POST') enrolled = true;
    else if (url !== pathUrl) throw new Error(url);
    return path(enrolled);
  });
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.enroll'));
  await view.findByText('curriculum.continue');
  expect(request).toHaveBeenCalledTimes(2);
  expect(view.getByText(/curriculum.optional/)).toBeTruthy();
  await fireEvent.press(view.getByText('Optional review'));
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('curriculum.continue'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    pathname: '/(app)/lessons/[lessonId]',
    params: expect.objectContaining({ lessonId: 'intro' }),
  })));
  expect(request).toHaveBeenCalledTimes(3);
  await view.unmount();
});

it('ignores late launch results when the learner has left the path', async () => {
  let finish!: (data: ReturnType<typeof path>) => void;
  const resolveLater = new Promise<ReturnType<typeof path>>(resolve => { finish = resolve; });
  const request = jest.fn().mockResolvedValueOnce(path(true)).mockReturnValueOnce(resolveLater);
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.continue'));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await act(async () => {
    mockBlur?.();
    finish(path(true));
    await resolveLater;
  });
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});
