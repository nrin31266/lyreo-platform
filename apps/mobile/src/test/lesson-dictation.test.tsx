import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { useApiClient } from '@/api/api-provider';
import { LessonActivityScreen } from '@/features/lessons/lesson-activity-screen';
import { defaultLearnerPreferences } from '@/features/preferences/api';

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useOptionalAppTheme: () => ({ colors: {} }),
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ lessonId: 'lesson', activityId: 'dictation' }),
}));
jest.mock('@/components/navigation/back-button', () => ({ BackButton: () => null }));
jest.mock('@/components/ui/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/features/lessons/lesson-media-player', () => ({ LessonMediaPlayer: () => null }));
jest.mock('@/features/lessons/lesson-word-sheet', () => ({ LessonWordSheet: () => null }));
jest.mock('@/features/lessons/study-display-sheet', () => ({ StudyDisplaySheet: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('shows only the cloze text before submission and unlocks context even with a low score', async () => {
  const progress = { id: 'dictation', activityType: 'DICTATION', enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1 };
  const masked = {
    id: 'sentence', text: 'We ____ today.', expectedText: null, attempted: false,
    audioStartMs: 100, audioEndMs: 500, vocabulary: [], grammar: [], notes: [],
    properNounHints: [], wordPool: [],
  };
  const revealed = {
    ...masked, text: 'We learn today.', expectedText: 'We learn today.', attempted: true,
    translation: 'Hôm nay chúng ta học.', bestScore: 45,
  };
  let attempted = false;
  const request = jest.fn(async (path: string, init?: { body?: string; idempotencyKey?: string }) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path.endsWith('/dictation/attempts')) {
      expect(JSON.parse(init?.body ?? '{}')).toEqual({ sentenceId: 'sentence', answer: 'We go today.' });
      expect(init?.idempotencyKey).toBeTruthy();
      attempted = true;
      return {
        attemptId: 'attempt', serverScore: 45, expectedText: revealed.text, sentence: revealed,
        diff: [{ operation: 'SUBSTITUTE', actual: 'go', expected: 'learn' }],
        completedItems: 0, totalItems: 1, activityCompleted: false, lessonCompleted: false,
      };
    }
    if (path.includes('/activities/')) {
      return {
        lessonId: 'lesson', activity: progress, properNounHints: true,
        sentences: [attempted ? revealed : masked],
      };
    }
    return { id: 'lesson', title: 'Sample lesson', activities: [progress] };
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(<QueryClientProvider client={cache}><LessonActivityScreen /></QueryClientProvider>);
  try {
    expect(await view.findByText(masked.text)).toBeTruthy();
    expect(view.queryByText(revealed.text)).toBeNull();
    expect(view.queryByText(revealed.translation)).toBeNull();
    await fireEvent.changeText(view.getByLabelText('lessons.dictation.answerLabel'), 'We go today.');
    await fireEvent.press(view.getByText('lessons.dictation.check'));
    expect(await view.findByText(revealed.translation)).toBeTruthy();
    expect(view.getByText('go')).toBeTruthy();
    expect(view.queryByText('lessons.dictation.activityComplete')).toBeNull();
    await waitFor(() => expect(cache.isMutating()).toBe(0));
  } finally {
    await view.unmount();
    cache.clear();
  }
});
