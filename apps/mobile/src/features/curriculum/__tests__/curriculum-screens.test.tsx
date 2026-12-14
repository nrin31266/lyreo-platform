import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { Dimensions } from 'react-native';
import { ApiError } from '@/api/errors';
import { parseCurriculumContext } from '@/navigation/routes';
import { useApiClient } from '@/api/api-provider';
import { CurriculumListScreen, CurriculumPathScreen } from '../curriculum-screens';

const mockPush = jest.fn();
const mockPathId = '00000000-0000-4000-8000-000000000001';
const mockRoute = { push: mockPush, replace: jest.fn() };
let mockBlur: (() => void) | undefined;

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/features/entitlement/use-entitlements', () => ({ useEntitlements: () => ({ getFeature: () => null }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => {
  const { Text } = require('react-native');
  return { UpgradePromptSheet: ({ open }: { open: boolean }) => open ? <Text>Access options</Text> : null };
});
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ pathId: mockPathId }),
  useRouter: () => mockRoute,
  useFocusEffect: (fn: () => () => void) => jest.requireActual('react').useEffect(() => {
    mockBlur = fn();
    return mockBlur;
  }, [fn]),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const mockToken = jest.fn(async () => 'learner-token');
jest.mock('@/auth/use-session', () => ({ useSession: () => ({ getValidAccessToken: mockToken }) }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'https://core.lyreo.test' }) }));
jest.mock('expo-image', () => {
  const { View } = require('react-native');
  return { Image: (props: unknown) => <View testID="path-art" {...props as object} /> };
});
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

it.each([[390, 1], [320, 1], [410, 1.5]])(
  'renders every published cover and full title at %i dp, font scale %s',
  async (width, fontScale) => {
    const dimensions = jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 844, fontScale, scale: 2 });
    const titles = [
      'Tiếng Anh Công sở & Đàm phán Quốc tế (B1–B2)',
      'TOEIC 500+ Nền tảng Vững chắc (Part 1–5)',
      'Chinh phục TOEIC 800+ Toàn diện (Part 3–7)',
      'TOEIC A1 Khởi động cho Người mới (0–350+)',
    ];
    const rows = titles.map((name, i) => ({
      ...path(false), id: `path-${i}`, name, requiredItems: 22, coverAssetId: `revision-${i}`,
      coverUrl: `/api/v1/curriculum/paths/path-${i}/cover`,
    }));
    const view = await open(<CurriculumListScreen />, async () => rows);
    try {
      // The query resolves before the four protected images receive their tokens.
      await waitFor(() => expect(view.queryAllByTestId('path-art')).toHaveLength(4), { timeout: 5000 });
      const images = view.getAllByTestId('path-art');
      rows.forEach(({ name, coverUrl, coverAssetId }, index) => {
        expect(view.getByText(name)).toBeTruthy();
        const uri = `https://core.lyreo.test${coverUrl}`;
        expect(images[index]).toHaveProp('source', {
          uri, headers: { Authorization: 'Bearer learner-token' }, cacheKey: `${uri}:${coverAssetId}`,
        });
        expect(images[index]).toHaveProp('contentFit', 'contain');
      });
      await fireEvent.press(view.getByText(titles[2]));
      expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({ params: { pathId: 'path-2' } }));
    } finally {
      await view.unmount();
      dimensions.mockRestore();
    }
  },
);

it('does not request artwork when absent, off origin or belonging to a different path', async () => {
  mockToken.mockClear();
  const view = await open(<CurriculumListScreen />, async () => [
    path(false),
    { ...path(false), id: 'other', name: 'Other', coverUrl: pathUrl + '/cover' },
    { ...path(false), id: 'remote', name: 'Remote', coverUrl: 'https://example.test/art' },
  ]);
  await view.findByText('Remote');
  expect(view.queryByTestId('path-art')).toBeNull();
  expect(mockToken).not.toHaveBeenCalled();
  await view.unmount();
});

it('shows long-title artwork in detail and recovers from a failed image after a cover revision', async () => {
  let coverAssetId = 'art-v1';
  const view = await open(<CurriculumPathScreen />, async () => ({
    ...path(coverAssetId === 'art-v2'), coverAssetId, coverUrl: pathUrl + '/cover',
    name: 'Tiếng Anh Công sở & Đàm phán Quốc tế (B1–B2)',
  }));
  await fireEvent(await view.findByTestId('path-art'), 'error', { error: 'HTTP 404' });
  expect(view.getByLabelText('media.imageUnavailable')).toBeTruthy();
  coverAssetId = 'art-v2';
  await fireEvent.press(view.getByText('curriculum.enroll'));
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  const updated = await view.findByTestId('path-art');
  expect(updated.props.source.cacheKey).toContain('art-v2');
  await view.unmount();
});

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
  expect(request).toHaveBeenCalledTimes(1);
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  await view.findByText('curriculum.continue');
  expect(request).toHaveBeenCalledTimes(2);
  expect(view.getByText(/curriculum.optional ·/)).toBeTruthy();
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

it('opens the recommended activity directly, without confusing it with the path outline', async () => {
  const view = await open(<CurriculumListScreen />, async url => {
    if (url === '/api/v1/curriculum/continue') {
      return { hasNext: true, pathId: mockPathId, itemId: 'item', contentType: 'LESSON', contentTitle: 'A short introduction' };
    }
    if (url === pathUrl) return path(true);
    return [
      { ...path(true), id: 'finished', name: 'Completed path', enrollmentStatus: 'COMPLETED', requiredItems: 3 },
      { ...path(false), id: 'new', name: 'New path', requiredItems: 3 },
      { ...path(true), requiredItems: 3, completedRequiredItems: 1 },
    ];
  });
  await view.findByText('curriculum.continue');
  expect(view.getAllByText(/Daily practice|New path|Completed path/).map(row => row.props.children))
    .toEqual(['Daily practice', 'New path', 'Completed path']);
  expect(view.getByRole('progressbar')).toHaveProp('accessibilityValue', { min: 0, max: 100, now: 33 });
  await fireEvent.press(view.getByText('curriculum.continue'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith(expect.objectContaining({
    pathname: '/(app)/lessons/[lessonId]',
  })));
  await view.unmount();
});

it('previews a free path without fake locks and sends nothing if joining is cancelled', async () => {
  const request = jest.fn().mockResolvedValue(path(false));
  const view = await open(<CurriculumPathScreen />, request);
  await view.findByText('curriculum.previewHint');
  expect(view.queryByText(/curriculum\.sequenceLock|curriculum\.itemStatus\.LOCKED|curriculum\.locked/)).toBeNull();
  await fireEvent.press(view.getByText('A short introduction'));
  await fireEvent.press(view.getByText('curriculum.enroll'));
  await fireEvent.press(view.getByText('common:actions.cancel'));
  expect(view.getByText('curriculum.enroll')).toBeTruthy();
  expect(request).toHaveBeenCalledTimes(1);
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});

it('allows retry on a failed join, blocks duplicate requests and never advances before confirmation', async () => {
  let finish!: (value: ReturnType<typeof path>) => void;
  const pending = new Promise<ReturnType<typeof path>>(resolve => { finish = resolve; });
  const request = jest.fn().mockResolvedValueOnce(path(false)).mockRejectedValueOnce(new Error('offline'))
    .mockReturnValueOnce(pending);
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.enroll'));
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  await view.findByText('curriculum.enrollFailed');
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  expect(request).toHaveBeenCalledTimes(3);
  expect(view.queryByText('curriculum.continue')).toBeNull();
  await act(async () => { finish(path(true)); await pending; });
  await view.findByText('curriculum.continue');
  expect(view.queryByText('curriculum.enrollFailed')).toBeNull();
  await view.unmount();
});

it('shows access options for a locked path even when the activity tree is hidden', async () => {
  const request = jest.fn().mockResolvedValue({ ...path(false), locked: true, sections: [] });
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.checkAccess'));
  expect(view.getByText('Access options')).toBeTruthy();
  expect(view.queryByText('curriculum.enroll')).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it('uses the server entitlement denial if access changes during enrollment', async () => {
  const request = jest.fn().mockResolvedValueOnce(path(false)).mockRejectedValueOnce(
    new ApiError({ kind: 'forbidden', code: 'FEATURE_ENTITLEMENT_REQUIRED' }),
  );
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.enroll'));
  await fireEvent.press(view.getByText('curriculum.confirmJoin'));
  await view.findByText('Access options');
  expect(view.queryByText('curriculum.continue')).toBeNull();
  expect(view.queryByText('curriculum.enrollFailed')).toBeNull();
  await view.unmount();
});

it('opens the current stage, expands previous work and preserves sequence locks', async () => {
  const data = path(true);
  const first = data.sections[0];
  first.items[0].progressStatus = 'COMPLETED';
  data.sections.push({ id: 'second', title: 'Week two', items: [
    { ...path(true).sections[0].items[0], id: 'today', contentTitle: 'At the station' },
    { ...first.items[0], id: 'future', contentTitle: 'Tomorrow', progressStatus: 'LOCKED' },
  ] });
  data.totalRequiredItems = 3;
  data.completedRequiredItems = 1;
  const view = await open(<CurriculumPathScreen />, async () => data);
  await view.findByText('Tomorrow');
  expect(view.queryByText('A short introduction')).toBeNull();
  expect(view.getByRole('button', { name: /Week one/ })).toHaveProp('accessibilityState', { expanded: false });
  await fireEvent.press(view.getByText('Week one'));
  expect(view.getByText('A short introduction')).toBeTruthy();
  await fireEvent.press(view.getByText('Tomorrow'));
  expect(view.getAllByText(/curriculum.sequenceLock/).length).toBeGreaterThan(0);
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});

it('offers only open optional practice on a completed path, without promising new progress', async () => {
  const data = path(true);
  data.enrollmentStatus = 'COMPLETED';
  data.completedRequiredItems = 1;
  data.sections[0].items[0].progressStatus = 'COMPLETED';
  data.sections[0].items[1].progressStatus = 'UNLOCKED';
  const view = await open(<CurriculumPathScreen />, async () => data);
  await view.findByText('curriculum.practiceHint');
  expect(view.queryByText('curriculum.continue')).toBeNull();
  expect(view.getByText(/curriculum.extraPractice/)).toBeTruthy();
  await fireEvent.press(view.getByText('A short introduction'));
  expect(mockPush).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('Optional review'));
  await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
  expect(parseCurriculumContext(mockPush.mock.calls[0][0].params.curriculumContext))
    .toMatchObject({ pathId: mockPathId, itemId: 'extra', practiceOnly: true });
  await view.unmount();
});

it('keeps recovery visible for a failed optional row and retries that row, not the suggested activity', async () => {
  const data = path(true);
  data.sections[0].items[1].progressStatus = 'UNLOCKED';
  const request = jest.fn().mockResolvedValueOnce(data).mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(data);
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('Optional review'));
  await view.findByText('curriculum.launchFailed');
  expect(mockPush).not.toHaveBeenCalled();
  expect(view.queryByText('curriculum.refreshFailed')).toBeNull();
  await fireEvent.press(view.getByRole('button', { name: /Week one/ }));
  expect(view.queryByText('Optional review')).toBeNull();
  await fireEvent.press(view.getByText('common:actions.retry'));
  // Navigation can resolve before React Query publishes the new mutation state to the screen.
  await waitFor(() => {
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(view.queryByText('curriculum.launchFailed')).toBeNull();
  });
  expect(mockPush.mock.calls[0][0].params.lessonId).toBe('review');
  await view.unmount();
});

it('does not launch a stale recommendation or retry a removed item', async () => {
  const original = path(true);
  const changed = path(true);
  changed.sections[0].items.shift();
  changed.sections[0].items[0].progressStatus = 'UNLOCKED';
  const request = jest.fn().mockResolvedValueOnce(original).mockResolvedValue(changed);
  const view = await open(<CurriculumPathScreen />, request);
  await fireEvent.press(await view.findByText('curriculum.continue'));
  await view.findByText('curriculum.launchFailed');
  expect(mockPush).not.toHaveBeenCalled();
  expect(view.queryByText('A short introduction')).toBeNull();
  await fireEvent.press(view.getByText('curriculum.recheck'));
  await waitFor(() => {
    expect(request).toHaveBeenCalledTimes(3);
    expect(view.queryByText('curriculum.launchFailed')).toBeNull();
  });
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
});
