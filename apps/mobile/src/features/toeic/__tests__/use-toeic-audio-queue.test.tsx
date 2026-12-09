import { act, render } from '@testing-library/react-native';
import type { AssessmentSessionView, ToeicSharedDirection } from '@/features/assessment/assessment-types';
import { useToeicAudioQueue, type UseToeicAudioQueueResult } from '../use-toeic-audio-queue';
import type { ToeicStep } from '../toeic-types';

const mockGetCachedAudioUri = jest.fn(async (url: string) => `file:///cache/${encodeURIComponent(url)}.mp3`);
const mockPlay = jest.fn(async () => undefined);
const mockPause = jest.fn();
const mockRetry = jest.fn();

type MockPlayerState = {
  localUri: string | null;
  isLoading: boolean;
  isPlaying: boolean;
  positionMs: number;
  durationMs: number;
  didJustFinish: boolean;
};

let mockPlayerState: MockPlayerState = {
  localUri: null,
  isLoading: true,
  isPlaying: false,
  positionMs: 0,
  durationMs: 0,
  didJustFinish: false,
};

let lastSourceUri: string | null = null;

jest.mock('expo-router/react-navigation', () => ({
  useIsFocused: () => true,
}));

jest.mock('@/auth/use-session', () => ({
  useSession: () => ({
    getValidAccessToken: jest.fn(async () => 'token'),
    refreshSession: jest.fn(async () => 'token-2'),
    invalidateSession: jest.fn(async () => undefined),
  }),
}));

jest.mock('@/config/env', () => ({
  getMobileEnv: () => ({ coreApiUrl: 'https://core.lyreo.test' }),
}));

jest.mock('@/media/audio-cache', () => ({
  getCachedAudioUri: (...args: unknown[]) => mockGetCachedAudioUri(String(args[0])),
}));

jest.mock('@/media/use-audio-player', () => ({
  useAudioPlayer: ({ sourceUri }: { sourceUri: string | null }) => {
    lastSourceUri = sourceUri;
    return {
      ...mockPlayerState,
      playbackRate: 1,
      loopRange: null,
      error: null,
      play: mockPlay,
      pause: mockPause,
      seekTo: jest.fn(async () => undefined),
      setRate: jest.fn(),
      setLoopRange: jest.fn(),
      clearLoopRange: jest.fn(),
      retry: mockRetry,
    };
  },
}));

function makeDirection(code: string, sortOrder: number): ToeicSharedDirection {
  return {
    code,
    sortOrder,
    titleEn: code,
    titleVi: code,
    bodyEn: `${code} body`,
    bodyVi: `${code} vi`,
    audioAssetId: `audio-${code}`,
    durationSeconds: 30,
    sampleImageAssetId: null,
    sampleCaptionEn: null,
    sampleCaptionVi: null,
  };
}

function makeStep(part: number, number: number): ToeicStep {
  return {
    id: `step-${number}`,
    part,
    media: [{ assetId: `audio-q${number}`, role: 'audio' }],
    questions: [
      {
        id: `q-${number}`,
        itemId: `item-${number}`,
        part,
        number,
        groupId: null,
        text: null,
        options: [],
        media: [],
        gapNumber: null,
      },
    ],
  };
}

const session = {
  id: 'session-1',
  mode: 'FULL_TEST',
  status: 'OPEN',
  directions: [
    makeDirection('LISTENING_INTRO', 1),
    makeDirection('PART_1', 2),
  ],
} as unknown as AssessmentSessionView;

const steps: ToeicStep[] = [makeStep(1, 1), makeStep(1, 2), makeStep(1, 3), makeStep(1, 4)];

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  lastSourceUri = null;
  mockPlayerState = {
    localUri: null,
    isLoading: true,
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
    didJustFinish: false,
  };
});

afterEach(() => {
  jest.useRealTimers();
});

it('auto-arms LISTENING_INTRO on fresh launch and auto-plays PART_1 and Q1 across skips', async () => {
  let queue!: UseToeicAudioQueueResult;
  function Harness() {
    queue = useToeicAudioQueue({ session, steps, enabled: true, draftReady: true, isResumed: false });
    return null;
  }

  const view = await render(<Harness />);
  expect(queue.activeTrack?.id).toBe('dir:LISTENING_INTRO');
  expect(lastSourceUri).toContain('audio-LISTENING_INTRO');

  mockPlayerState = {
    localUri: 'file:///cache/intro.mp3',
    isLoading: false,
    isPlaying: false,
    positionMs: 0,
    durationMs: 24000,
    didJustFinish: false,
  };
  await view.rerender(<Harness />);
  expect(mockPlay).toHaveBeenCalledTimes(1);

  mockPlay.mockClear();
  await act(async () => {
    queue.skipCurrentDirection();
  });
  expect(queue.activeTrack?.id).toBe('dir:PART_1');

  mockPlayerState = {
    localUri: 'file:///cache/part1.mp3',
    isLoading: false,
    isPlaying: false,
    positionMs: 0,
    durationMs: 63000,
    didJustFinish: false,
  };
  await view.rerender(<Harness />);
  expect(mockPlay).toHaveBeenCalledTimes(1);

  mockPlay.mockClear();
  await act(async () => {
    queue.skipCurrentDirection();
  });
  expect(queue.activeTrack?.id).toBe('step:step-1');

  mockPlayerState = {
    localUri: 'file:///cache/q1.mp3',
    isLoading: false,
    isPlaying: false,
    positionMs: 0,
    durationMs: 20000,
    didJustFinish: false,
  };
  await view.rerender(<Harness />);
  expect(mockPlay).toHaveBeenCalledTimes(1);

  await view.unmount();
});

it('never double-skips step-1 -> step-2 -> step-3 when didJustFinish lingers right after advance', async () => {
  let queue!: UseToeicAudioQueueResult;
  const onAutoNavigateStep = jest.fn();
  function Harness() {
    queue = useToeicAudioQueue({
      session,
      steps,
      enabled: true,
      draftReady: true,
      isResumed: true,
      currentStepId: 'step-1',
      onAutoNavigateStep,
    });
    return null;
  }

  const view = await render(<Harness />);
  expect(queue.activeTrack?.id).toBe('step:step-1');

  // Start playing step-1 and let >= 450ms elapse so playback is confirmed.
  mockPlayerState = {
    localUri: 'file:///cache/q1.mp3',
    isLoading: false,
    isPlaying: true,
    positionMs: 1200,
    durationMs: 20000,
    didJustFinish: false,
  };
  await view.rerender(<Harness />);
  await act(async () => {
    jest.advanceTimersByTime(450);
  });

  // Step 1 finishes cleanly -> advances after 600ms pause ONLY to step-2.
  mockPlayerState = {
    ...mockPlayerState,
    isPlaying: false,
    positionMs: 20000,
    didJustFinish: true,
  };
  await view.rerender(<Harness />);
  await act(async () => {
    jest.advanceTimersByTime(650);
  });
  expect(queue.activeTrack?.id).toBe('step:step-2');
  expect(onAutoNavigateStep).toHaveBeenCalledTimes(1);
  expect(onAutoNavigateStep).toHaveBeenLastCalledWith(1, 'q-2');

  // Even if didJustFinish: true stays lingering transiently right on track transition,
  // step-2 MUST NOT skip immediately to step-3.
  await act(async () => {
    jest.advanceTimersByTime(200);
  });
  expect(queue.activeTrack?.id).toBe('step:step-2');
  expect(onAutoNavigateStep).toHaveBeenCalledTimes(1);

  await view.unmount();
});

it('resuming at step-3 jumps queue index directly to step-3 instead of LISTENING_INTRO', async () => {
  let queue!: UseToeicAudioQueueResult;
  function Harness() {
    queue = useToeicAudioQueue({
      session,
      steps,
      enabled: true,
      draftReady: true,
      isResumed: true,
      currentStepId: 'step-3',
    });
    return null;
  }

  const view = await render(<Harness />);
  expect(queue.activeTrack?.id).toBe('step:step-3');
  expect(lastSourceUri).toContain('audio-q3');
  await view.unmount();
});

it('gates audio loading on draftReady until local draft hydration completes and replays cleanly on play()', async () => {
  let queue!: UseToeicAudioQueueResult;
  function Harness({ draftReady }: { draftReady: boolean }) {
    queue = useToeicAudioQueue({
      session,
      steps,
      enabled: true,
      draftReady,
      isResumed: true,
      currentStepId: 'step-3',
    });
    return null;
  }

  const view = await render(<Harness draftReady={false} />);
  expect(lastSourceUri).toBeNull();
  expect(mockGetCachedAudioUri).not.toHaveBeenCalled();

  await view.rerender(<Harness draftReady />);
  expect(lastSourceUri).toContain('audio-q3');
  expect(mockGetCachedAudioUri).toHaveBeenCalled();

  mockPlayerState = {
    ...mockPlayerState,
    isLoading: false,
    isPlaying: false,
    durationMs: 12000,
    didJustFinish: true,
  };
  await view.rerender(<Harness draftReady />);
  mockPlay.mockClear();
  await act(async () => {
    await queue.controller.play();
  });
  expect(mockPlay).toHaveBeenCalledTimes(1);
  await view.unmount();
});
