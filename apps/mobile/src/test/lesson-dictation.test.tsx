import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { LessonActivityScreen } from '@/features/lessons/lesson-activity-screen';
import { clearLessonModeSettings } from '@/features/lessons/lesson-mode-settings-store';
import { defaultLearnerPreferences } from '@/features/preferences/api';

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useOptionalAppTheme: () => ({ colors: {} }),
}));
jest.mock('expo-router', () => ({
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
  useLocalSearchParams: () => ({ lessonId: 'lesson', activityId: 'dictation' }),
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
}));
jest.mock('@/components/navigation/back-button', () => ({ BackButton: () => null }));
jest.mock('@/components/ui/screen', () => ({
  Screen: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('@/features/lessons/lesson-media-player', () => ({ LessonMediaPlayer: () => null }));
jest.mock('@/features/lessons/lesson-word-sheet', () => ({ LessonWordSheet: () => null }));
jest.mock('@/features/lessons/study-display-sheet', () => ({ StudyDisplaySheet: () => null }));
jest.mock('@/features/lessons/shadowing/shadowing-practice', () => ({ ShadowingPractice: () => null }));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

it('shows DailyDictation progressive hints before completion and unlocks full context on match or reveal', async () => {
  await clearLessonModeSettings();
  const progress = { id: 'dictation', activityType: 'DICTATION', enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1 };
  const masked = {
    id: 'sentence', text: 'We ____ today.', expectedText: null, attempted: false,
    audioStartMs: 100, audioEndMs: 500, words: [], vocabulary: [], grammar: [], notes: [],
    properNounHints: [], thoughtGroups: [], wordPool: [],
  };
  const revealed = {
    ...masked, text: 'We learn today.', expectedText: 'We learn today.', attempted: true,
    translation: 'Hôm nay chúng ta học.', bestScore: 100,
  };
  let attempted = false;
  const request = jest.fn(async (path: string, init?: { body?: string; idempotencyKey?: string }) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path.endsWith('/dictation/check-progress')) {
      const parsed = JSON.parse(init?.body ?? '{}') as { sentenceId: string; answer: string; revealFull: boolean };
      expect(parsed.sentenceId).toBe('sentence');
      if (parsed.revealFull) {
        return {
          matched: false,
          revealed: true,
          matchedWords: 1,
          totalWords: 3,
          matchedPrefix: 'We',
          nextHintWord: 'learn',
          maskedTail: '*****',
          firstWrongWordIndex: 1,
          expectedText: revealed.text,
          translation: revealed.translation,
          sentence: null,
          completedItems: null,
          totalItems: null,
          activityCompleted: false,
          lessonCompleted: false,
        };
      }
      if (parsed.answer.toLowerCase().includes('learn')) {
        attempted = true;
        return {
          matched: true,
          revealed: true,
          matchedWords: 3,
          totalWords: 3,
          matchedPrefix: 'We learn today.',
          nextHintWord: null,
          maskedTail: '',
          firstWrongWordIndex: null,
          expectedText: revealed.text,
          translation: revealed.translation,
          sentence: revealed,
          completedItems: 1,
          totalItems: 1,
          activityCompleted: true,
          lessonCompleted: true,
        };
      }
      return {
        matched: false,
        revealed: false,
        matchedWords: 1,
        totalWords: 3,
        matchedPrefix: 'We',
        nextHintWord: 'learn',
        maskedTail: '*****',
        firstWrongWordIndex: 1,
        expectedText: null,
        translation: null,
        sentence: null,
        completedItems: null,
        totalItems: null,
        activityCompleted: false,
        lessonCompleted: false,
      };
    }
    if (path.includes('/activities/')) {
      const includePool = path.includes('wordPool=true');
      const source = attempted ? revealed : masked;
      return {
        lessonId: 'lesson', activity: progress, properNounHints: true,
        sentences: [{ ...source, wordPool: includePool ? ['We', 'learn', 'today'] : [] }],
      };
    }
    return { id: 'lesson', title: 'Sample lesson', activities: [progress] };
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const view = await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={cache}><LessonActivityScreen /></QueryClientProvider>
    </SafeAreaProvider>,
  );
  try {
    expect(await view.findByText(masked.text)).toBeTruthy();
    expect(view.getByLabelText('lessons.watch.replaySentence')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('lessons.dictation.wordPoolToggle'));
    expect(await view.findByText('today')).toBeTruthy();
    await fireEvent.press(view.getByText('today'));
    expect(view.getByLabelText('lessons.dictation.answerLabel').props.value).toBe('today');
    await fireEvent.press(view.getByText('today'));
    expect(view.getByLabelText('lessons.dictation.answerLabel').props.value).toBe('');
    await fireEvent.press(view.getByLabelText('lessons.dictation.wordPoolToggle'));
    await waitFor(() => expect(view.queryByText('today')).toBeNull());
    expect(view.queryByText(revealed.text)).toBeNull();
    expect(view.queryByText(revealed.translation)).toBeNull();

    // Progressive check with typo reveals only nextHintWord + maskedTail, never full translation
    await fireEvent.changeText(view.getByLabelText('lessons.dictation.answerLabel'), 'We go');
    await fireEvent.press(view.getByText('lessons.dictation.check'));
    expect(await view.findByText('lessons.dictation.hintTitle')).toBeTruthy();
    expect(view.getByText('learn')).toBeTruthy();
    expect(view.queryByText(revealed.translation)).toBeNull();

    // Eye reveal button shows expected text + translation and can toggle hidden cleanly
    await fireEvent.press(view.getByRole('button', { name: 'lessons.dictation.revealAnswer' }));
    expect(await view.findByText(revealed.translation)).toBeTruthy();
    await fireEvent.press(view.getByRole('button', { name: 'lessons.dictation.hideAnswer' }));
    await waitFor(() => expect(view.queryByText(revealed.translation)).toBeNull());

    // Typing full sentence marks activity complete without showing redundant 100% bestScore badge
    await fireEvent.changeText(view.getByLabelText('lessons.dictation.answerLabel'), 'We learn today');
    await fireEvent.press(view.getByText('lessons.dictation.check'));
    expect(await view.findByText('lessons.dictation.activityComplete')).toBeTruthy();
    expect(view.queryByText(/lessons\.dictation\.bestScore/)).toBeNull();
    await waitFor(() => expect(cache.isMutating()).toBe(0));
  } finally {
    await view.unmount();
    cache.clear();
  }
});
