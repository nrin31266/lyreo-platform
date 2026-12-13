import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { buildCurriculumPathRoute, buildLessonRoute, type CurriculumContext } from '@/navigation/routes';
import type { PathDetail } from '../curriculum-api';
import { CurriculumNextStepBar, CurriculumStudyBanner } from '../curriculum-study';

const mockRouter = { replace: jest.fn(), dismissTo: jest.fn() };
let mockFocused = true;

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('expo-router', () => ({
  useIsFocused: () => mockFocused,
  useRouter: () => mockRouter,
  useFocusEffect: (fn: () => () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('expo-image', () => ({ Image: 'ImageFixture' }));
jest.mock('@/providers/AppThemeProvider', () => {
  const { getSemanticTheme } = require('@/theme');
  const theme = { mode: 'dark', colors: getSemanticTheme('dark') };
  return { useAppTheme: () => theme, useOptionalAppTheme: () => theme };
});

const context: CurriculumContext = {
  pathId: 'path', itemId: 'first', contentType: 'LESSON', config: { activityType: 'WATCH' },
};

function path(): PathDetail {
  return {
    id: 'path', name: 'B1 listening', level: 'B1', enrollmentStatus: 'ACTIVE', locked: false,
    completedRequiredItems: 1, totalRequiredItems: 2, requiredFeatureKey: null, description: null, coverUrl: null,
    sections: [{ id: 'airport', title: 'At the airport', items: [
      { id: 'first', contentType: 'LESSON', contentTitle: 'Departure', contentReferenceId: 'intro',
        required: true, progressStatus: 'COMPLETED', config: { activityType: 'WATCH' } },
      { id: 'second', contentType: 'LESSON', contentTitle: 'Check-in', contentReferenceId: 'check-in',
        required: true, progressStatus: 'UNLOCKED', config: {} },
    ] }],
  };
}

function mount(view: ReactElement, request: () => Promise<PathDetail>, cached?: PathDetail) {
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false, gcTime: 0 } },
  });
  if (cached) cache.setQueryData(queryKeys.curriculum.path(context.pathId), cached);
  const wrapper = ({ children }: PropsWithChildren) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  return render(view, { wrapper });
}

beforeEach(() => {
  mockRouter.replace.mockClear();
  mockRouter.dismissTo.mockClear();
  mockFocused = true;
});

it('holds back stale Next through failure and retry, previews the confirmed target and replaces the result', async () => {
  let finish!: (data: PathDetail) => void;
  const deferred = new Promise<PathDetail>(resolve => { finish = resolve; });
  const request = jest.fn(async () => path()).mockRejectedValueOnce(new Error('Network')).mockReturnValueOnce(deferred);
  const view = await mount(<CurriculumNextStepBar context={context} />, request, path());
  await view.findByText('curriculum.loadFailed');
  expect(view.queryByText('curriculum.next')).toBeNull();
  await fireEvent.press(view.getByText('curriculum.recheck'));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  expect(view.queryByText('curriculum.next')).toBeNull();
  await act(async () => finish(path()));
  await view.findByText('Check-in');
  expect(view.getByText(/At the airport/)).toBeTruthy();
  await fireEvent.press(view.getByText('curriculum.next'));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith(buildLessonRoute({
    lessonId: 'check-in', curriculumContext: {
      pathId: 'path', itemId: 'second', sectionTitle: 'At the airport', contentType: 'LESSON', config: {},
    },
  })));
  expect(request).toHaveBeenCalledTimes(3);
  await view.unmount();
});

it('returns to the right path and cancels a pending next launch before the response arrives', async () => {
  let finish!: (data: PathDetail) => void;
  const deferred = new Promise<PathDetail>(resolve => { finish = resolve; });
  const request = jest.fn(() => deferred).mockResolvedValueOnce(path());
  const view = await mount(<CurriculumNextStepBar context={context} />, request);
  await fireEvent.press(await view.findByText('curriculum.next'));
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2));
  await fireEvent.press(view.getByText('curriculum.returnToPath'));
  expect(mockRouter.dismissTo).toHaveBeenCalledWith(buildCurriculumPathRoute('path'));
  await act(async () => { finish(path()); await deferred; });
  expect(mockRouter.replace).not.toHaveBeenCalled();
  await view.unmount();
});

it('does not claim a finished path while the next unlock is being projected', async () => {
  const delayed = path();
  delayed.sections[0].items[1].progressStatus = 'LOCKED';
  const request = jest.fn(async () => path()).mockResolvedValueOnce(delayed);
  const view = await mount(<CurriculumNextStepBar context={context} />, request);
  await view.findByText('curriculumStudy.unlocking');
  expect(view.queryByText('curriculum.pathCompleted')).toBeNull();
  await view.findByText('Check-in', {}, { timeout: 3500 });
  expect(request).toHaveBeenCalledTimes(2);
  await view.unmount();
});

it('does not poll for offscreen results or extra practice on a completed path', async () => {
  mockFocused = false;
  const request = jest.fn(async () => path());
  const view = await mount(<CurriculumNextStepBar context={context} />, request);
  expect(request).not.toHaveBeenCalled();
  mockFocused = true;
  const extra = { ...context, practiceOnly: true as const };
  await view.rerender(<><CurriculumStudyBanner context={extra} /><CurriculumNextStepBar context={extra} /></>);
  expect(view.getByText(/curriculumStudy.extra$/)).toBeTruthy();
  expect(view.getAllByText('curriculumStudy.extraHint')).toHaveLength(2);
  expect(view.queryByText('curriculum.next')).toBeNull();
  expect(request).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('curriculum.returnToPath'));
  expect(mockRouter.dismissTo).toHaveBeenCalledWith(buildCurriculumPathRoute('path'));
  await view.unmount();
});

it('offers remaining activities for a whole lesson without starting another attempt', async () => {
  const fullLesson = { ...context, config: {} };
  const active = path();
  active.sections[0].items[0].config = {};
  active.sections[0].items[0].progressStatus = 'IN_PROGRESS';
  const view = await mount(<CurriculumNextStepBar context={fullLesson} />, async () => active);
  await fireEvent.press(await view.findByText('curriculumStudy.lessonActivities'));
  expect(mockRouter.replace).toHaveBeenCalledWith(buildLessonRoute({ lessonId: 'intro', curriculumContext: fullLesson }));
  expect(view.queryByText('curriculum.next')).toBeNull();
  await view.unmount();
});

it('requires a fresh matching outcome on return even when the cache was completed', async () => {
  const request = jest.fn(async () => path());
  const view = await mount(<CurriculumNextStepBar context={context} />, request);
  await view.findByText('curriculum.next');
  mockFocused = false;
  await view.rerender(<CurriculumNextStepBar context={context} />);
  mockFocused = true;
  await view.rerender(<CurriculumNextStepBar context={context} matchesOutcome={() => false} />);
  await view.findByText('curriculumStudy.mismatch');
  expect(view.queryByText('curriculum.next')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
  await view.unmount();
});
