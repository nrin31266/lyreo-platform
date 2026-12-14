import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { APP_ROUTES, buildCurriculumPathRoute, parseCurriculumContext, type CurriculumContext } from '@/navigation/routes';
import { parseGrammarQuizLaunch } from '@/navigation/grammar-route';
import { parseToeicDetailParams, parseToeicSessionLaunch } from '@/navigation/toeic-route';
import { parsePracticeLaunch } from '@/navigation/vocabulary-practice-route';
import type { CurriculumItem, PathDetail } from '../curriculum-api';
import { CurriculumNextStepBar } from '../curriculum-study';

// Only the transport, router and UI providers are fixtures. Exercise the actual query cache,
// completion projection, launcher, route builder and parser together.
const mockRouter = { replace: jest.fn(), dismissTo: jest.fn() };
jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useIsFocused: () => true,
  useFocusEffect: (fn: () => () => void) => jest.requireActual('react').useEffect(fn, [fn]),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({ UpgradePromptSheet: () => null }));
jest.mock('@/providers/AppThemeProvider', () => ({ useOptionalAppTheme: () => null }));

const id = (n: number) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const context: CurriculumContext = { pathId: id(1), itemId: id(2), contentType: 'LESSON' };
const pathUrl = '/api/v1/curriculum/paths/' + context.pathId;
const contentId = id(4);
const targets = {
  LESSON: { config: { activityType: 'WATCH', sentenceIds: [id(5)] }, route: '/(app)/lessons/[lessonId]/activities/[activityId]' },
  VOCABULARY_REVIEW: { config: { entryIds: [id(5), id(6)] }, route: APP_ROUTES.vocabulary.practice },
  GRAMMAR_PRACTICE: { config: { subtopicIds: [id(5)], questionCount: 6 }, route: APP_ROUTES.grammar.session },
  TOEIC_DRILL: { config: { parts: [1, 3], questionCount: 8 }, route: APP_ROUTES.toeic.session },
  TOEIC_TEST: { config: {}, route: APP_ROUTES.toeic.detail },
} satisfies Record<CurriculumItem['contentType'], { config: CurriculumItem['config']; route: string }>;

function projection(contentType: keyof typeof targets): PathDetail {
  return {
    id: context.pathId, name: 'Daily practice', level: 'B1', description: null, coverUrl: null,
    locked: false, requiredFeatureKey: null, enrollmentStatus: 'ACTIVE',
    completedRequiredItems: 1, totalRequiredItems: 2,
    sections: [{ id: id(7), title: 'Bài tập', items: [
      { id: context.itemId, required: true, progressStatus: 'COMPLETED', contentType: 'LESSON',
        contentReferenceId: id(8), contentTitle: 'Introduction', config: {} },
      { id: id(3), required: true, progressStatus: 'UNLOCKED', contentType,
        contentReferenceId: contentId, contentTitle: 'Next activity', config: targets[contentType].config },
    ] }],
  };
}

async function openBar(request: jest.Mock, cached?: PathDetail) {
  mockRouter.replace.mockClear();
  mockRouter.dismissTo.mockClear();
  jest.mocked(useApiClient).mockReturnValue({ request });
  const cache = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false, gcTime: 0 } },
  });
  if (cached) cache.setQueryData(queryKeys.curriculum.path(context.pathId), cached);
  return render(<QueryClientProvider client={cache}><CurriculumNextStepBar context={context} /></QueryClientProvider>);
}

it.each(Object.keys(targets) as (keyof typeof targets)[])('continues into %s using the new server slice, not cached progress', async type => {
  const path = projection(type);
  let confirm!: (path: PathDetail) => void;
  const pending = new Promise<PathDetail>(resolve => { confirm = resolve; });
  const request = jest.fn(async (url: string) => {
    if (url === pathUrl) return path;
    if (url === '/api/v1/lessons/' + contentId) return { activities: [{ id: id(9), enabled: true, activityType: 'WATCH' }] };
    if (url === '/api/v1/grammar/catalogs/topic/' + contentId) return { id: contentId, locked: false };
    if (url === '/api/v1/toeic/catalog/' + contentId) return {
      title: 'Listening', parts: [{ part: 1, questionCount: 6 }, { part: 3, questionCount: 9 }],
    };
    throw new Error('Unexpected request ' + url);
  }).mockReturnValueOnce(pending);
  const view = await openBar(request, projection('TOEIC_TEST'));
  expect(view.getByText('curriculum.updating')).toBeTruthy();
  expect(view.queryByText('curriculum.next')).toBeNull();
  await act(async () => { confirm(path); await pending; });
  await fireEvent.press(await view.findByText('curriculum.next'));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledTimes(1));

  const [{ pathname, params }] = mockRouter.replace.mock.calls[0];
  expect(pathname).toBe(targets[type].route);
  expect(parseCurriculumContext(params.curriculumContext)).toEqual({
    pathId: context.pathId, itemId: id(3), contentType: type, sectionTitle: 'Bài tập', config: targets[type].config,
  });
  switch (type) {
    case 'LESSON': expect(params).toMatchObject({ lessonId: contentId, activityId: id(9) }); break;
    case 'VOCABULARY_REVIEW': expect(parsePracticeLaunch(params)).toMatchObject({
      kind: 'CREATE', input: { scope: { type: 'UNIT', id: contentId }, entryIds: [id(5), id(6)] },
    }); break;
    case 'GRAMMAR_PRACTICE': expect(parseGrammarQuizLaunch(params)).toMatchObject({
      kind: 'CREATE', catalogId: contentId, subtopicIds: [id(5)], limit: 6,
    }); break;
    case 'TOEIC_DRILL': expect(parseToeicSessionLaunch(params)).toMatchObject({
      kind: 'CREATE_DRILL', testId: contentId, parts: [1, 3], practiceStyle: 'DRILL',
    }); break;
    case 'TOEIC_TEST': expect(parseToeicDetailParams(params)?.testId).toBe(contentId); break;
  }
  await view.unmount();
});

it('revalidates the next item on tap if another device already finished the path', async () => {
  const finished = projection('TOEIC_TEST');
  finished.sections[0].items[1].progressStatus = 'COMPLETED';
  finished.enrollmentStatus = 'COMPLETED';
  finished.completedRequiredItems = 2;
  const request = jest.fn().mockResolvedValueOnce(projection('TOEIC_TEST')).mockResolvedValue(finished);
  const view = await openBar(request);
  await fireEvent.press(await view.findByText('curriculum.next'));
  expect(await view.findByText('curriculum.pathCompleted')).toBeTruthy();
  expect(view.queryByText('curriculum.next')).toBeNull();
  expect(mockRouter.replace).not.toHaveBeenCalled();
  await fireEvent.press(view.getByText('curriculum.returnToPath'));
  expect(mockRouter.dismissTo).toHaveBeenCalledWith(buildCurriculumPathRoute(context.pathId));
  await view.unmount();
});

it('does not unlock cached content when the current projection is unavailable', async () => {
  const request = jest.fn().mockRejectedValue(new Error('Offline'));
  const view = await openBar(request, projection('VOCABULARY_REVIEW'));
  expect(await view.findByText('curriculum.loadFailed')).toBeTruthy();
  expect(view.queryByText('curriculum.next')).toBeNull();
  expect(view.queryByText('curriculum.completed')).toBeNull();
  await view.unmount();
});
