import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, renderHook, waitFor, within } from '@testing-library/react-native';
import type { PropsWithChildren, ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { LessonActivityScreen } from '@/features/lessons/lesson-activity-screen';
import { clearLessonModeSettings } from '@/features/lessons/lesson-mode-settings-store';
import {
  clearAllPendingShadowingAttempts,
  savePendingShadowingAttempt,
} from '@/features/lessons/shadowing/pending-attempt-store';
import { useShadowingAttemptPlayer } from '@/features/lessons/shadowing/use-shadowing-attempt-player';
import { defaultLearnerPreferences } from '@/features/preferences/api';
import { useAudioPlayer } from '@/media/use-audio-player';
import { useAudioRecorder } from '@/media/use-audio-recorder';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockDismissTo = jest.fn();
let mockCurriculumContext: string | undefined;
const mockPlay = jest.fn(async () => undefined);
const mockPause = jest.fn(async () => undefined);
const mockSeekTo = jest.fn(async () => undefined);
const mockAttemptPlay = jest.fn(async () => undefined);
const mockAttemptPause = jest.fn();
const mockAttemptSeekTo = jest.fn(async () => undefined);
const mockStartRecording = jest.fn(async () => true);
const mockStopRecording = jest.fn(async () => 'file:///mock-recording.m4a');
const mockClearRecording = jest.fn();
const mockTogglePreview = jest.fn(async () => undefined);
const mockStopPreview = jest.fn();

let mockRecordingUri: string | null = null;
let mockUpgradeSheetProps: { open: boolean; error?: ApiError | null } | null = null;
let mockWordSheetSelection: { term: string } | null = null;

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/config/env', () => ({ getMobileEnv: () => ({ coreApiUrl: 'https://core.lyreo.test' }) }));
jest.mock('@/providers/AppThemeProvider', () => ({
  useOptionalAppTheme: () => ({
    mode: 'light',
    colors: {
      background: 'white',
      foreground: 'black',
      surface: 'white',
      surfaceElevated: 'white',
      primary: 'blue',
      primaryForeground: 'white',
      primarySubtle: 'lightblue',
      primarySubtleForeground: 'navy',
      muted: 'lightgray',
      mutedForeground: 'gray',
      border: 'silver',
      focusRing: 'blue',
      success: 'green',
      successSubtle: 'lightgreen',
      successSubtleForeground: 'darkgreen',
      warning: 'orange',
      warningSubtle: 'lightyellow',
      warningSubtleForeground: 'brown',
      destructive: 'red',
      destructiveSubtle: 'pink',
      destructiveSubtleForeground: 'darkred',
    },
  }),
}));
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, back: mockBack, dismissTo: mockDismissTo }),
  useFocusEffect: (fn: () => void) => jest.requireActual('react').useEffect(fn, [fn]),
  useLocalSearchParams: () => ({ lessonId: 'lesson-1', activityId: 'act-shad', curriculumContext: mockCurriculumContext }),
  useIsFocused: () => true,
}));
jest.mock('expo-haptics', () => ({
  NotificationFeedbackType: { Success: 'success' },
  notificationAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  selectionAsync: jest.fn(async () => undefined),
}));
jest.mock('@/components/navigation/back-button', () => ({ BackButton: () => null }));
jest.mock('@/components/ui/screen', () => ({ Screen: ({ children }: PropsWithChildren) => children }));
jest.mock('@/components/ui/sheet', () => ({
  Sheet: ({ open, title, children, footer }: PropsWithChildren<{ open: boolean; title?: string; footer?: ReactElement }>) => {
    const { Text, View } = require('react-native');
    return open ? <View accessibilityLabel={title}><Text>{title}</Text>{children}{footer}</View> : null;
  },
}));
jest.mock('@/features/entitlement/upgrade-prompt-sheet', () => ({
  UpgradePromptSheet: (props: { open: boolean; error?: ApiError | null }) => {
    mockUpgradeSheetProps = props;
    const { Text } = require('react-native');
    return props.open ? <Text>{`UpgradePrompt:${props.error?.code ?? 'NONE'}`}</Text> : null;
  },
}));
jest.mock('@/features/lessons/study-display-sheet', () => ({ StudyDisplaySheet: () => null }));
jest.mock('@/features/lessons/lesson-word-sheet', () => ({
  LessonWordSheet: ({ selection }: { selection: { term: string } }) => {
    mockWordSheetSelection = selection;
    const { Text } = require('react-native');
    return <Text>{`WordSheet:${selection.term}`}</Text>;
  },
}));
jest.mock('@/features/lessons/lesson-media-player', () => ({
  LessonMediaPlayer: ({ onControllerChange }: { onControllerChange: (ctrl: unknown) => void }) => {
    const React = require('react');
    React.useEffect(() => {
      onControllerChange({
        isPlaying: false,
        isLoading: false,
        positionMs: 0,
        durationMs: 6000,
        playbackRate: 1,
        loopRange: null,
        error: null,
        play: mockPlay,
        pause: mockPause,
        seekTo: mockSeekTo,
        setRate: jest.fn(),
        setLoopRange: jest.fn(),
        clearLoopRange: jest.fn(),
        getPositionMs: () => 0,
        subscribePosition: () => () => undefined,
      });
    }, [onControllerChange]);
    return null;
  },
}));
jest.mock('@/media/use-audio-recorder', () => ({
  useAudioRecorder: jest.fn(),
}));
jest.mock('@/media/use-audio-player', () => ({
  useAudioPlayer: jest.fn(),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (params?.score !== undefined && key.includes('bestScore')) return `${key}:${params.score}`;
      if (params?.remaining !== undefined) return `${key}:${params.remaining}/${params.limit}`;
      if (params?.ipa !== undefined) return `${key}:${params.ipa}`;
      return key;
    },
    i18n: { language: 'en' },
  }),
}));

const baseLessonDetail = {
  id: 'lesson-1',
  title: 'Shadowing Demo',
  description: null,
  imageUrl: null,
  sourceType: 'AUDIO',
  revision: 7,
  videoId: null,
  sourceStartMs: null,
  sourceEndMs: null,
  audioReady: true,
  cefr: 'B1',
  contentType: 'DIALOGUE',
  accent: 'US',
  locale: 'vi',
  channelId: null,
  channelTitle: null,
  categories: [],
  progress: { status: 'NOT_STARTED', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 1 },
  activities: [
    { id: 'act-shad', activityType: 'SHADOWING', position: 0, enabled: true, status: 'NOT_STARTED', completedItems: 0, totalItems: 1, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null },
  ],
  sentences: [],
  updatedAt: '2026-12-10T00:00:00Z',
  accessMode: 'PUBLIC',
  requiredFeatureKey: null,
  locked: false,
};

const baseActivityPayload = {
  lessonId: 'lesson-1',
  revision: 7,
  videoId: null,
  sourceStartMs: null,
  sourceEndMs: null,
  audioReady: true,
  activity: baseLessonDetail.activities[0],
  hintLevel: null,
  properNounHints: null,
  sentences: [
    {
      id: 'sent-1',
      position: 0,
      audioStartMs: 0,
      audioEndMs: 2500,
      text: 'Hello world.',
      expectedText: 'Hello world.',
      attempted: false,
      words: [
        { position: 0, surfaceText: 'Hello', startMs: 0, endMs: 800, charStart: 0, charEnd: 5, tokenStart: 0, tokenEnd: 1, masked: false },
        { position: 1, surfaceText: 'world.', startMs: 800, endMs: 2000, charStart: 6, charEnd: 12, tokenStart: 1, tokenEnd: 2, masked: false },
      ],
      properNounHints: [],
      translation: 'Xin chào thế giới.',
      ipa: '/həˈloʊ wɜːrld/',
      vocabulary: [],
      grammar: [],
      notes: [],
      thoughtGroups: [],
      wordPool: [],
    },
  ],
};

const scoredResult = {
  schemaVersion: 1,
  outcome: 'SCORED',
  durationMs: 2000,
  transcript: 'Hello word',
  scores: { overall: 82, accuracy: 80, fluency: 85, completeness: 100 },
  words: [
    {
      text: 'Hello',
      referenceIndex: 0,
      error: 'NONE',
      accuracy: 95,
      startMs: 100,
      endMs: 600,
      phonemes: [{ ipa: 'h', accuracy: 96, startMs: 100, endMs: 220 }],
    },
    {
      text: 'world',
      referenceIndex: 1,
      error: 'MISPRONUNCIATION',
      accuracy: 52,
      startMs: 700,
      endMs: 1500,
      phonemes: [
        { ipa: 'ɜː', accuracy: 41, startMs: 800, endMs: 1100 },
        { ipa: 'w', accuracy: 88, startMs: 700, endMs: 800 },
      ],
    },
  ],
};

function setupRecorderMock(uri: string | null) {
  mockRecordingUri = uri;
  jest.mocked(useAudioRecorder).mockImplementation(() => ({
    isRecording: false,
    durationMs: uri ? 1800 : 0,
    maxDurationSeconds: 12,
    meteringLevels: [],
    recordingUri: mockRecordingUri,
    fileSizeBytes: uri ? 24_000 : null,
    permissionStatus: 'granted',
    canAskAgain: true,
    error: null,
    isPreviewPlaying: false,
    previewPositionMs: 0,
    previewDurationMs: uri ? 1800 : 0,
    startRecording: mockStartRecording,
    stopRecording: mockStopRecording,
    clearRecording: mockClearRecording,
    togglePreview: mockTogglePreview,
    stopPreview: mockStopPreview,
    openSettings: jest.fn(async () => undefined),
    createFormDataFactory: (partName = 'audio') =>
      mockRecordingUri
        ? () => {
            const fd = new FormData();
            fd.append(partName, { uri: mockRecordingUri } as unknown as Blob);
            return fd;
          }
        : null,
  }));
}

function setupAttemptPlayerMock(overrides: Partial<ReturnType<typeof useAudioPlayer>> = {}) {
  jest.mocked(useAudioPlayer).mockImplementation((opts) => ({
    localUri: opts.sourceUri ? 'file:///cached-attempt.wav' : null,
    didJustFinish: false,
    isPlaying: false,
    isLoading: false,
    positionMs: 0,
    durationMs: 2000,
    playbackRate: 1,
    loopRange: null,
    error: null,
    play: mockAttemptPlay,
    pause: mockAttemptPause,
    seekTo: mockAttemptSeekTo,
    setRate: jest.fn(),
    setLoopRange: jest.fn(),
    clearLoopRange: jest.fn(),
    getPositionMs: () => 0,
    subscribePosition: () => () => undefined,
    retry: jest.fn(),
    ...overrides,
  }));
}

async function renderShadowing() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const Wrapper = ({ children }: PropsWithChildren) => (
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 24, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </SafeAreaProvider>
  );
  return { client, view: await render(<Wrapper><LessonActivityScreen /></Wrapper>) };
}

beforeEach(async () => {
  jest.clearAllMocks();
  mockUpgradeSheetProps = null;
  mockCurriculumContext = undefined;
  mockWordSheetSelection = null;
  await clearAllPendingShadowingAttempts();
  await clearLessonModeSettings();
  setupRecorderMock('file:///mock-recording.m4a');
  setupAttemptPlayerMock();
});

it('runs full Shadowing submit, stepped polling, word/IPA inspection, slice replay, and A/B compare', async () => {
  let pollCount = 0;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.includes('/shadowing/sentences/sent-1/constraints?revision=7')) {
      return {
        revision: 7,
        maxDurationSeconds: 12,
        maxUploadBytes: 8_388_608,
        startMs: 0,
        endMs: 2500,
        quotaAllowed: true,
        tier: 'FREE',
        quotaLimit: 5,
        quotaRemaining: 5,
        quotaResetAt: '2026-12-12T00:00:00Z',
        lockReason: null,
      };
    }
    if (path.endsWith('/activities/act-shad')) return baseActivityPayload;
    if (path === '/api/v1/shadowing-attempts/att-1') {
      pollCount += 1;
      if (pollCount === 1) {
        return {
          attemptId: 'att-1',
          jobId: 'job-1',
          lessonId: 'lesson-1',
          activityId: 'act-shad',
          sentenceId: 'sent-1',
          revision: 7,
          referenceText: 'Hello world.',
          expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          audioAvailable: true,
          recordingPurgedAt: null,
          status: 'QUEUED',
          errorCode: null,
          outcome: null,
          overallScore: null,
          result: null,
          createdAt: '2026-12-11T00:00:00Z',
        };
      }
      return {
        attemptId: 'att-1',
        jobId: 'job-1',
        lessonId: 'lesson-1',
        activityId: 'act-shad',
        sentenceId: 'sent-1',
        revision: 7,
        referenceText: 'Hello world.',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        audioAvailable: true,
        recordingPurgedAt: null,
        status: 'SUCCEEDED',
        errorCode: null,
        outcome: 'SCORED',
        overallScore: 82,
        result: scoredResult,
        createdAt: '2026-12-11T00:00:00Z',
      };
    }
    throw new Error(`Unexpected GET/POST path: ${path}`);
  });

  const requestMultipart = jest.fn(async (path: string, createFormData: () => FormData) => {
    expect(path).toBe('/api/v1/lessons/lesson-1/activities/act-shad/shadowing/sentences/sent-1/attempts?revision=7');
    const fd = createFormData();
    expect(fd).toBeInstanceOf(FormData);
    return {
      attemptId: 'att-1',
      jobId: 'job-1',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      quotaLimit: 5,
      quotaRemaining: 4,
      quotaResetAt: '2026-12-12T00:00:00Z',
    };
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as never, requestMultipart: requestMultipart as never });

  const { client, view } = await renderShadowing();
  expect(await view.findByText('lessons.shadowing.quotaRemaining:5/5')).toBeTruthy();

  await fireEvent.press(await view.findByText('lessons.shadowing.submitRecording'));
  await waitFor(() => expect(requestMultipart).toHaveBeenCalledTimes(1));

  // Wait for QUEUED then SCORED feedback
  expect(await view.findByText('lessons.shadowing.passedBadge', {}, { timeout: 6000 })).toBeTruthy();
  expect(view.getByText('82%')).toBeTruthy();
  expect(view.getByText('lessons.shadowing.wordReview')).toBeTruthy();

  // Weakest phoneme sorted first (/ɜː/ · 41 before /w/ · 88)
  expect(view.getByText('/ɜː/ · 41')).toBeTruthy();
  await fireEvent.press(view.getByLabelText('lessons.shadowing.playPhoneme:ɜː'));
  await waitFor(() => expect(mockAttemptSeekTo).toHaveBeenCalledWith(785));
  expect(mockAttemptPlay).toHaveBeenCalled();

  // Lookup word opens LessonWordSheet
  await fireEvent.press(view.getByText('lessons.shadowing.lookupWord'));
  expect(mockWordSheetSelection?.term).toBe('world');

  // A/B reference toggle plays reference sentence
  const playRefButtons = view.getAllByText('lessons.shadowing.playReference');
  await fireEvent.press(playRefButtons[playRefButtons.length - 1]!);
  expect(mockPlay).toHaveBeenCalled();

  await view.unmount();
  client.clear();
});

it('handles 403 QUOTA_EXCEEDED, 413 payloadTooLarge, 409 STALE_REVISION, retry preserving Idempotency-Key, NO_SPEECH, and cancel', async () => {
  let attemptMode: 'error_network' | 'too_large' | 'quota' | 'stale' | 'no_speech' | 'cancel' = 'error_network';
  const recordedKeys: string[] = [];

  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.includes('/constraints')) {
      return {
        revision: 7,
        maxDurationSeconds: 12,
        maxUploadBytes: 8_388_608,
        startMs: 0,
        endMs: 2500,
        quotaAllowed: true,
        tier: 'FREE',
        quotaLimit: 5,
        quotaRemaining: 3,
        quotaResetAt: '2026-12-12T00:00:00Z',
        lockReason: null,
      };
    }
    if (path.endsWith('/activities/act-shad')) return baseActivityPayload;
    if (path === '/api/v1/shadowing-attempts/att-ns') {
      return {
        attemptId: 'att-ns',
        jobId: 'job-ns',
        lessonId: 'lesson-1',
        activityId: 'act-shad',
        sentenceId: 'sent-1',
        revision: 7,
        referenceText: 'Hello world.',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        audioAvailable: true,
        recordingPurgedAt: null,
        status: 'SUCCEEDED',
        errorCode: null,
        outcome: 'NO_SPEECH',
        overallScore: null,
        result: { schemaVersion: 1, outcome: 'NO_SPEECH', durationMs: 1200, transcript: null, scores: {}, words: [] },
        createdAt: '2026-12-11T00:00:00Z',
      };
    }
    if (path === '/api/v1/shadowing-attempts/att-cancel') {
      return {
        attemptId: 'att-cancel',
        jobId: 'job-c',
        lessonId: 'lesson-1',
        activityId: 'act-shad',
        sentenceId: 'sent-1',
        revision: 7,
        referenceText: 'Hello world.',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        audioAvailable: true,
        recordingPurgedAt: null,
        status: attemptMode === 'cancel' ? 'QUEUED' : 'CANCELLED',
        errorCode: null,
        outcome: null,
        overallScore: null,
        result: null,
        createdAt: '2026-12-11T00:00:00Z',
      };
    }
    if (path === '/api/v1/shadowing-attempts/att-cancel/cancel') {
      attemptMode = 'no_speech';
      return undefined;
    }
    throw new Error(`Unexpected path: ${path}`);
  });

  const requestMultipart = jest.fn(async (_path: string, _fd: () => FormData, opts?: { idempotencyKey?: string }) => {
    if (opts?.idempotencyKey) recordedKeys.push(opts.idempotencyKey);
    if (attemptMode === 'error_network') {
      throw new ApiError({ kind: 'network' });
    }
    if (attemptMode === 'too_large') {
      throw new ApiError({ kind: 'payloadTooLarge', status: 413 });
    }
    if (attemptMode === 'quota') {
      throw new ApiError({
        kind: 'forbidden',
        status: 403,
        code: 'QUOTA_EXCEEDED',
        featureKey: 'speech.shadowing',
        resetAt: '2026-12-12T00:00:00Z',
      });
    }
    if (attemptMode === 'stale') {
      throw new ApiError({
        kind: 'conflict',
        status: 409,
        code: 'STALE_REVISION',
      });
    }
    if (attemptMode === 'cancel') {
      return {
        attemptId: 'att-cancel',
        jobId: 'job-c',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        quotaLimit: null,
        quotaRemaining: null,
        quotaResetAt: null,
      };
    }
    return {
      attemptId: 'att-ns',
      jobId: 'job-ns',
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      quotaLimit: null,
      quotaRemaining: null,
      quotaResetAt: null,
    };
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as never, requestMultipart: requestMultipart as never });

  const { client, view } = await renderShadowing();
  try {
    await fireEvent.press(await view.findByText('lessons.shadowing.submitRecording'));
    expect(await view.findByText('lessons.shadowing.errors.submitFailed')).toBeTruthy();

    // Retry preserves exact Idempotency-Key and replay null does not clobber quota 3/5
    attemptMode = 'no_speech';
    await fireEvent.press(view.getByText('lessons.shadowing.retrySubmit'));
    expect(recordedKeys).toHaveLength(2);
    expect(recordedKeys[0]).toBe(recordedKeys[1]);
    expect(await view.findByText('lessons.shadowing.noSpeechTitle')).toBeTruthy();
    expect(view.getByText('lessons.shadowing.quotaRemaining:3/5')).toBeTruthy();

    // 413 payloadTooLarge displays size error
    attemptMode = 'too_large';
    await fireEvent.press(view.getByText('lessons.shadowing.submitRecording'));
    expect(await view.findByText('lessons.shadowing.errors.fileTooLarge')).toBeTruthy();

    // Quota error opens UpgradePromptSheet
    attemptMode = 'quota';
    await fireEvent.press(view.getByText('lessons.shadowing.retrySubmit'));
    expect(await view.findByText('UpgradePrompt:QUOTA_EXCEEDED')).toBeTruthy();
    expect(mockUpgradeSheetProps?.error?.resetAt).toBe('2026-12-12T00:00:00Z');

    // Cancel queued job
    attemptMode = 'cancel';
    await fireEvent.press(view.getByText('lessons.shadowing.retrySubmit'));
    const cancelBtn = await view.findByText('lessons.shadowing.cancelAssessment');
    await fireEvent.press(cancelBtn);
    expect(await view.findByText('lessons.shadowing.status.CANCELLED')).toBeTruthy();

    // Stale revision shows reload lesson CTA and disables submit until reload
    attemptMode = 'stale';
    await fireEvent.press(view.getByText('lessons.shadowing.submitRecording'));
    expect(await view.findByText('lessons.shadowing.errors.reloadLesson')).toBeTruthy();
  } finally {
    await view.unmount();
    client.clear();
  }
});

it('resumes pending attempt from AsyncStorage and supports History sheet with 24h expired audio', async () => {
  await savePendingShadowingAttempt({
    attemptId: 'att-pending',
    jobId: 'job-p',
    lessonId: 'lesson-1',
    activityId: 'act-shad',
    sentenceId: 'sent-1',
    revision: 7,
    expiresAt: '2099-01-01T00:00:00Z',
    createdAt: '2026-12-11T00:00:00Z',
  });

  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.includes('/constraints')) {
      return {
        revision: 7,
        maxDurationSeconds: 12,
        maxUploadBytes: 8_388_608,
        startMs: 0,
        endMs: 2500,
        quotaAllowed: true,
        tier: 'PLUS',
        quotaLimit: 100,
        quotaRemaining: 99,
        quotaResetAt: '2026-12-12T00:00:00Z',
        lockReason: null,
      };
    }
    if (path.endsWith('/activities/act-shad')) return baseActivityPayload;
    if (path === '/api/v1/shadowing-attempts/att-pending') {
      return {
        attemptId: 'att-pending',
        jobId: 'job-p',
        lessonId: 'lesson-1',
        activityId: 'act-shad',
        sentenceId: 'sent-1',
        revision: 7,
        referenceText: 'Hello world.',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        audioAvailable: true,
        recordingPurgedAt: null,
        status: 'SUCCEEDED',
        errorCode: null,
        outcome: 'SCORED',
        overallScore: 82,
        result: scoredResult,
        createdAt: '2026-12-11T00:00:00Z',
      };
    }
    if (path.startsWith('/api/v1/lessons/lesson-1/attempts')) {
      return {
        items: [
          {
            attemptId: 'att-old',
            lessonId: 'lesson-1',
            activityId: 'act-shad',
            sentenceId: 'sent-1',
            activityType: 'SHADOWING',
            serverScore: 76,
            answerText: 'Hello world',
            expectedText: 'Hello world.',
            detail: scoredResult,
            createdAt: '2026-12-01T00:00:00Z',
          },
        ],
        total: 1,
        page: 0,
        size: 20,
        hasMore: false,
      };
    }
    if (path === '/api/v1/shadowing-attempts/att-old') {
      return {
        attemptId: 'att-old',
        jobId: 'job-old',
        lessonId: 'lesson-1',
        activityId: 'act-shad',
        sentenceId: 'sent-1',
        revision: 7,
        referenceText: 'Hello world.',
        expiresAt: '2026-12-02T00:00:00Z',
        audioAvailable: false,
        recordingPurgedAt: '2026-12-02T00:05:00Z',
        status: 'SUCCEEDED',
        errorCode: null,
        outcome: 'SCORED',
        overallScore: 76,
        result: scoredResult,
        createdAt: '2026-12-01T00:00:00Z',
      };
    }
    throw new Error(`Unexpected path: ${path}`);
  });

  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderShadowing();
  // Automatically resumed pending attempt and rendered scored feedback
  expect(await view.findByText('lessons.shadowing.passedBadge')).toBeTruthy();

  // Open History sheet and inspect expired 24h attempt
  await fireEvent.press(view.getByLabelText('lessons.shadowing.history.button'));
  const sheet = await view.findByLabelText('lessons.shadowing.history.title');
  expect(await within(sheet).findByText('76%')).toBeTruthy();

  await fireEvent.press(within(sheet).getByText('76%'));
  expect(await within(sheet).findByText('lessons.shadowing.recordingExpired24h')).toBeTruthy();

  await view.unmount();
  client.clear();
});

it('shows the next path activity for a scoped Shadowing result only when Core confirms completion', async () => {
  mockCurriculumContext = JSON.stringify({
    pathId: 'path-1', itemId: 'item-1', contentType: 'LESSON',
    config: { activityType: 'SHADOWING', sentenceIds: ['sent-1'] },
  });
  let confirmed = false;
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.endsWith('/activities/act-shad?sentenceIds=sent-1')) return {
      ...baseActivityPayload,
      sentences: baseActivityPayload.sentences.map(row => ({ ...row, bestScore: 85, attempted: true })),
    };
    if (path.includes('/constraints?')) return { quotaAllowed: true, revision: 7 };
    if (path === '/api/v1/curriculum/paths/path-1') return {
      id: 'path-1', enrollmentStatus: 'ACTIVE', locked: false,
      sections: [{ id: 'section-1', title: 'This week', items: [
        { id: 'item-1', progressStatus: confirmed ? 'COMPLETED' : 'IN_PROGRESS', contentType: 'LESSON', required: true },
        { id: 'item-2', progressStatus: 'UNLOCKED', contentType: 'LESSON', contentReferenceId: 'lesson-2',
          contentTitle: 'Second lesson', required: true, config: {} },
      ] }],
    };
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });
  const { view, client } = await renderShadowing();
  expect(await view.findByText('curriculum.updating')).toBeTruthy();
  expect(view.queryByText('curriculum.next')).toBeNull();
  expect(view.queryByText('lessons.shadowing.summary.backToCurriculum')).toBeNull();
  confirmed = true;
  await fireEvent.press(await view.findByText('curriculum.next', {}, { timeout: 4000 }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith(expect.objectContaining({
    pathname: '/(app)/lessons/[lessonId]', params: expect.objectContaining({ lessonId: 'lesson-2' }),
  })));
  await fireEvent.press(view.getByText('curriculum.returnToPath'));
  expect(mockDismissTo).toHaveBeenCalledWith({
    pathname: '/(app)/curriculum/[pathId]', params: { pathId: 'path-1' },
  });
  await view.unmount();
  client.clear();
});

it('releases an open Shadowing recording at Core expiry and blocks even an old play callback', async () => {
  jest.useFakeTimers();
  try {
    const deadline = Date.now() + 2_000;
    const hook = await renderHook(() => useShadowingAttemptPlayer({
      attemptId: 'deadline', audioAvailable: true, expiresAt: new Date(deadline).toISOString(), words: [],
    }));
    expect(useAudioPlayer).toHaveBeenLastCalledWith(expect.objectContaining({
      sourceUri: 'https://core.lyreo.test/api/v1/shadowing-attempts/deadline/audio', expiresAtMs: deadline,
    }));
    const playback = hook.result.current.toggleFullPlayback;
    expect(hook.result.current.audioUnavailable).toBe(false);
    await act(async () => { jest.advanceTimersByTime(2_000); });
    expect(hook.result.current.audioUnavailable).toBe(true);
    expect(useAudioPlayer).toHaveBeenLastCalledWith(expect.objectContaining({ sourceUri: null }));
    await playback();
    expect(mockAttemptPlay).not.toHaveBeenCalled();
    await hook.unmount();
  } finally {
    jest.useRealTimers();
  }
});

it('shows the microphone switcher only when 2 or more inputs exist and selects the chosen input', async () => {
  const selectInput = jest.fn();
  const base = {
    isRecording: false,
    durationMs: 0,
    maxDurationSeconds: 12,
    meteringLevels: [],
    recordingUri: null,
    fileSizeBytes: null,
    permissionStatus: 'granted' as const,
    canAskAgain: true,
    error: null,
    isPreviewPlaying: false,
    previewPositionMs: 0,
    previewDurationMs: 0,
    startRecording: mockStartRecording,
    stopRecording: mockStopRecording,
    clearRecording: mockClearRecording,
    togglePreview: mockTogglePreview,
    stopPreview: mockStopPreview,
    openSettings: jest.fn(async () => undefined),
    createFormDataFactory: () => null,
    selectInput,
    refreshInputs: jest.fn(),
  };

  jest.mocked(useAudioRecorder).mockImplementation(() => ({
    ...base,
    availableInputs: [{ uid: 'built-in', name: 'Built-in Mic', type: 'BuiltIn' }],
    selectedInputUid: 'built-in',
  }));
  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.endsWith('/activities/act-shad')) return baseActivityPayload;
    if (path.includes('/constraints?')) return { quotaAllowed: true, revision: 7 };
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const single = await renderShadowing();
  await single.view.findByLabelText('media.tapToRecord');
  expect(single.view.queryByLabelText('lessons.shadowing.micSourceTitle')).toBeNull();
  await single.view.unmount();
  single.client.clear();

  jest.mocked(useAudioRecorder).mockImplementation(() => ({
    ...base,
    availableInputs: [
      { uid: 'built-in', name: 'Built-in Mic', type: 'BuiltIn' },
      { uid: 'usb-mic', name: 'USB Headset Mic', type: 'USB' },
    ],
    selectedInputUid: 'built-in',
  }));

  const multi = await renderShadowing();
  const switcher = await multi.view.findByLabelText('lessons.shadowing.micSourceTitle');
  await fireEvent.press(switcher);
  await fireEvent.press(await multi.view.findByText('USB Headset Mic'));
  expect(selectInput).toHaveBeenCalledWith('usb-mic');
  await multi.view.unmount();
  multi.client.clear();
});

it('pauses active playback and waits for audio output drain before starting the mic', async () => {
  const events: string[] = [];
  mockPause.mockImplementation(async () => {
    events.push('pause');
  });
  mockStartRecording.mockImplementation(async () => {
    events.push('startRecording');
    return true;
  });

  jest.mocked(useAudioRecorder).mockReturnValue({
    isRecording: false,
    durationMs: 0,
    maxDurationSeconds: 12,
    meteringLevels: [],
    recordingUri: null,
    fileSizeBytes: null,
    permissionStatus: 'granted',
    canAskAgain: true,
    error: null,
    isPreviewPlaying: true,
    previewPositionMs: 0,
    previewDurationMs: 1000,
    startRecording: mockStartRecording,
    stopRecording: mockStopRecording,
    clearRecording: mockClearRecording,
    togglePreview: mockTogglePreview,
    stopPreview: () => {
      events.push('stopPreview');
    },
    openSettings: jest.fn(async () => undefined),
    createFormDataFactory: () => null,
  });

  const request = jest.fn(async (path: string) => {
    if (path.endsWith('/preferences')) return defaultLearnerPreferences;
    if (path === '/api/v1/lessons/lesson-1') return baseLessonDetail;
    if (path.endsWith('/activities/act-shad')) return baseActivityPayload;
    if (path.includes('/constraints?')) return { quotaAllowed: true, revision: 7 };
    throw new Error('Unexpected request: ' + path);
  });
  jest.mocked(useApiClient).mockReturnValue({ request: request as never });

  const { client, view } = await renderShadowing();
  await fireEvent.press(await view.findByLabelText('media.tapToRecord'));
  await waitFor(() => expect(mockStartRecording).toHaveBeenCalledTimes(1));
  expect(events.indexOf('stopPreview')).toBeLessThan(events.indexOf('startRecording'));
  await view.unmount();
  client.clear();
});
