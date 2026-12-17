import { act, fireEvent, render } from '@testing-library/react-native';
import { AppState, Linking } from 'react-native';
import { runFullPurgePipeline } from '@/api/full-purge';
import { Avatar } from '@/components/ui/avatar';
import { AudioPlayerBar } from '@/media/audio-player-bar';
import { ShadowingRecorderDock } from '@/features/lessons/shadowing/shadowing-recorder-dock';
import { AudioRecorderControl } from '@/media/audio-recorder-control';
import { resetAudioSessionModeForTests } from '@/media/audio-session';
import { AuthImage } from '@/media/auth-image';
import type { PlaybackController } from '@/media/types';
import { useAudioPlayer } from '@/media/use-audio-player';
import {
  AAC_M4A_RECORDING_OPTIONS,
  useAudioRecorder,
} from '@/media/use-audio-recorder';
import { YouTubePlayer } from '@/media/youtube-player';

const mockGetValidAccessToken = jest.fn(async () => 'access-token-1');
const mockRefreshSession = jest.fn(async () => 'access-token-2');
const mockInvalidateSession = jest.fn(async () => undefined);

jest.mock('@/auth/use-session', () => ({
  useSession: () => ({
    status: 'authenticated',
    getValidAccessToken: mockGetValidAccessToken,
    refreshSession: mockRefreshSession,
    invalidateSession: mockInvalidateSession,
  }),
}));

jest.mock('@/config/env', () => ({
  getMobileEnv: () => ({ coreApiUrl: 'https://core.lyreo.test' }),
}));

jest.mock('@/providers/AppThemeProvider', () => ({
  useOptionalAppTheme: () => ({
    mode: 'light',
    colors: {
      foreground: 'black',
      mutedForeground: 'gray',
      border: 'lightgray',
      primary: 'blue',
      primaryForeground: 'white',
      accent: 'purple',
      success: 'green',
      warning: 'orange',
      destructive: 'red',
      info: 'teal',
    },
  }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params && 'rate' in params ? `${key}:${params.rate}` : key,
    i18n: { resolvedLanguage: 'en' },
  }),
}));

const mockGetCachedAudioUri = jest.fn(async (url: string) =>
  url.startsWith('file://') ? url : 'file:///cache/lyreo-media/audio/mock.mp3',
);

jest.mock('@/media/audio-cache', () => {
  const actual = jest.requireActual('@/media/audio-cache');
  return {
    ...actual,
    getCachedAudioUri: (url: string) => mockGetCachedAudioUri(url),
  };
});

const mockPlayerInstance = {
  play: jest.fn(),
  pause: jest.fn(),
  replace: jest.fn(),
  seekTo: jest.fn(async () => undefined),
  setPlaybackRate: jest.fn(),
  shouldCorrectPitch: true,
};
const mockUseExpoAudioPlayer = jest.fn((_source: unknown, _options: unknown) => mockPlayerInstance);

let mockPlayerStatus = {
  id: 'player-1',
  currentTime: 2,
  duration: 20,
  playing: false,
  isLoaded: true,
  isBuffering: false,
  didJustFinish: false,
  playbackRate: 1,
  error: null as string | null,
};

const mockRecorderInstance = {
  uri: 'file:///cache/recording.m4a',
  prepareToRecordAsync: jest.fn(async () => undefined),
  record: jest.fn(),
  stop: jest.fn(async () => undefined),
};

let mockRecorderState = {
  canRecord: true,
  isRecording: false,
  durationMillis: 1500,
  mediaServicesDidReset: false,
  metering: -18,
  url: 'file:///cache/recording.m4a',
};

const mockSetAudioModeAsync = jest.fn(async (_mode: unknown) => undefined);
const mockGetRecordingPermissionsAsync = jest.fn(async () => ({
  granted: true,
  status: 'granted',
  canAskAgain: true,
}));
const mockRequestRecordingPermissionsAsync = jest.fn(async () => ({
  granted: true,
  status: 'granted',
  canAskAgain: true,
}));

jest.mock('expo-audio', () => ({
  IOSOutputFormat: { MPEG4AAC: 'aac ' },
  AudioQuality: { MEDIUM: 64 },
  AudioModule: {
    getRecordingPermissionsAsync: () => mockGetRecordingPermissionsAsync(),
    requestRecordingPermissionsAsync: () => mockRequestRecordingPermissionsAsync(),
  },
  setAudioModeAsync: (mode: unknown) => mockSetAudioModeAsync(mode),
  useAudioPlayer: (source: unknown, options: unknown) => mockUseExpoAudioPlayer(source, options),
  useAudioPlayerStatus: () => mockPlayerStatus,
  useAudioRecorder: () => mockRecorderInstance,
  useAudioRecorderState: () => mockRecorderState,
}));

let mockNetInfoConnected = true;
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: {
    fetch: jest.fn(async () => ({ isConnected: mockNetInfoConnected })),
    addEventListener: jest.fn(() => () => undefined),
  },
}));

jest.mock('lucide-react-native', () => {
  const actualReact = jest.requireActual('react') as typeof import('react');
  const { View } = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, prop: string) => {
        if (prop === '__esModule') return true;
        return (props: Record<string, unknown>) =>
          actualReact.createElement(View, { testID: `icon-${String(prop)}`, ...props });
      },
    },
  );
});

const mockYoutubeIframeProps: Array<Record<string, unknown>> = [];
const mockGetYouTubeTime = jest.fn<Promise<number>, []>(async () => 12);
const mockGetYouTubeDuration = jest.fn<Promise<number>, []>(async () => 60);
const mockGetYouTubeVideoUrl = jest.fn<Promise<string>, []>(
  async () => 'https://www.youtube.com/watch?v=abc123',
);
const mockYouTubeSeekTo = jest.fn<void, [number, boolean]>();
jest.mock('react-native-youtube-iframe', () => {
  const actualReact = jest.requireActual('react') as typeof import('react');
  const { View } = require('react-native');
  return {
    __esModule: true,
    PLAYER_STATES: {
      ENDED: 'ended',
      PAUSED: 'paused',
      PLAYING: 'playing',
      UNSTARTED: 'unstarted',
      BUFFERING: 'buffering',
      VIDEO_CUED: 'video cued',
    },
    default: actualReact.forwardRef((props: Record<string, unknown>, ref: React.Ref<unknown>) => {
      mockYoutubeIframeProps.push(props);
      actualReact.useImperativeHandle(ref, () => ({
        getCurrentTime: mockGetYouTubeTime,
        getDuration: mockGetYouTubeDuration,
        getVideoUrl: mockGetYouTubeVideoUrl,
        seekTo: mockYouTubeSeekTo,
      }));
      return actualReact.createElement(View, { testID: 'mock-youtube-iframe' });
    }),
  };
});

const mockExpoImageProps: Array<Record<string, unknown>> = [];
jest.mock('expo-image', () => {
  const actualReact = jest.requireActual('react') as typeof import('react');
  const { View } = require('react-native');
  return {
    Image: (props: Record<string, unknown>) => {
      mockExpoImageProps.push(props);
      return actualReact.createElement(View, { testID: 'mock-expo-image' });
    },
  };
});

jest.mock('expo-file-system', () => ({
  File: class MockFile {
    exists = true;
    size = 4096;
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  resetAudioSessionModeForTests();
  mockYoutubeIframeProps.length = 0;
  mockGetYouTubeTime.mockResolvedValue(12);
  mockGetYouTubeDuration.mockResolvedValue(60);
  mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=abc123');
  mockExpoImageProps.length = 0;
  mockNetInfoConnected = true;
  mockPlayerStatus = {
    id: 'player-1',
    currentTime: 2,
    duration: 20,
    playing: false,
    isLoaded: true,
    isBuffering: false,
    didJustFinish: false,
    playbackRate: 1,
    error: null,
  };
  mockRecorderState = {
    canRecord: true,
    isRecording: false,
    durationMillis: 1500,
    mediaServicesDidReset: false,
    metering: -18,
    url: 'file:///cache/recording.m4a',
  };
});

it('AudioPlayerBar triggers play, compact speed cycle, and A-B loop toggle', async () => {
  const controller: PlaybackController = {
    isPlaying: false,
    isLoading: false,
    positionMs: 10000,
    durationMs: 30000,
    playbackRate: 1.0,
    loopRange: null,
    error: null,
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
    setRate: jest.fn(),
    setLoopRange: jest.fn(),
    clearLoopRange: jest.fn(),
  };

  const view = await render(<AudioPlayerBar controller={controller} title="Track 1" />);

  await fireEvent.press(view.getByRole('button', { name: 'media.play' }));
  expect(controller.play).toHaveBeenCalledTimes(1);

  await fireEvent.press(view.getByRole('button', { name: 'media.speedRate:1' }));
  expect(controller.setRate).toHaveBeenCalledWith(1.25);

  await fireEvent.press(view.getByRole('button', { name: 'media.loopSetA' }));
  await view.rerender(
    <AudioPlayerBar
      controller={{ ...controller, positionMs: 18000 }}
      title="Track 1"
    />,
  );
  await fireEvent.press(view.getByRole('button', { name: 'media.loopSetB' }));
  expect(controller.setLoopRange).toHaveBeenCalledWith({
    startMs: 10000,
    endMs: 18000,
  });
  await view.unmount();
});

it('useAudioPlayer caches protected audio to file://, sets iOS silent mode, and pauses on AppState background', async () => {
  let appStateListener: ((state: string) => void) | undefined;
  const addEventSpy = jest
    .spyOn(AppState, 'addEventListener')
    .mockImplementation((_type, listener) => {
      appStateListener = listener as (state: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });

  let latestController!: ReturnType<typeof useAudioPlayer>;
  function Harness() {
    latestController = useAudioPlayer({
      sourceUri: 'https://core.lyreo.test/api/v1/lessons/1/audio',
      defaultPlaybackSpeed: 1.25,
    });
    return null;
  }

  const view = await render(<Harness />);
  await act(async () => {
    await Promise.resolve();
  });

  expect(mockSetAudioModeAsync).toHaveBeenCalledWith({
    allowsRecording: false,
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    interruptionMode: 'doNotMix',
    interruptionModeAndroid: 'doNotMix',
  });
  expect(mockGetCachedAudioUri).toHaveBeenCalledWith(
    'https://core.lyreo.test/api/v1/lessons/1/audio',
  );
  expect(latestController.localUri).toBe('file:///cache/lyreo-media/audio/mock.mp3');
  expect(mockPlayerInstance.replace).toHaveBeenCalledWith(
    'file:///cache/lyreo-media/audio/mock.mp3',
  );
  expect(latestController.playbackRate).toBe(1.25);

  await act(async () => {
    appStateListener?.('background');
  });
  expect(mockPlayerInstance.pause).toHaveBeenCalled();

  await view.unmount();
  addEventSpy.mockRestore();
});

it('uses Expo asset caching for bundled audio without asking for a Bearer token', async () => {
  let controller!: ReturnType<typeof useAudioPlayer>;
  function Harness() {
    controller = useAudioPlayer({ sourceUri: 17 });
    return null;
  }

  const view = await render(<Harness />);
  expect(mockUseExpoAudioPlayer).toHaveBeenCalledWith(17, { updateInterval: 100, downloadFirst: true });
  expect(mockGetCachedAudioUri).not.toHaveBeenCalled();
  expect(mockGetValidAccessToken).not.toHaveBeenCalled();
  await controller.play();
  expect(mockPlayerInstance.play).toHaveBeenCalledTimes(1);
  await view.unmount();
});

it('YouTubePlayer passes segment bounds, pauses in background, and shows offline fallback UI', async () => {
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={5000}
      sourceEndMs={25000}
      defaultPlaybackSpeed={1.5}
      showControls
    />,
  );

  expect(view.getByTestId('mock-youtube-iframe')).toBeTruthy();
  const lastProps = mockYoutubeIframeProps[mockYoutubeIframeProps.length - 1];
  expect(lastProps.videoId).toBe('abc123');
  expect(lastProps.playbackRate).toBe(1.5);
  expect(lastProps.initialPlayerParams).toEqual(
    expect.objectContaining({
      start: 5,
      end: 25,
      showClosedCaptions: false,
      iv_load_policy: 3,
    }),
  );

  await view.rerender(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={5000}
      sourceEndMs={25000}
      isOffline
      showControls
    />,
  );
  expect(view.getByText('media.youtubeOffline')).toBeTruthy();
  expect(view.queryByText('media.audioError')).toBeNull();
  expect(view.queryByRole('button', { name: 'common:actions.retry' })).toBeNull();
  await view.unmount();
});

it('YouTubePlayer waits for the current time reply before polling the iframe again', async () => {
  jest.useFakeTimers();
  let reply!: (seconds: number) => void;
  mockGetYouTubeTime.mockImplementationOnce(() => new Promise((resolve) => { reply = resolve; }));
  const view = await render(<YouTubePlayer videoId="abc123" sourceStartMs={5000} sourceEndMs={25000} autoPlay />);
  try {
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });
    await act(async () => { jest.advanceTimersByTime(1_000); });
    expect(mockGetYouTubeTime).toHaveBeenCalledTimes(1);
    await act(async () => { reply(12); });
    await act(async () => { jest.advanceTimersByTime(250); });
    expect(mockGetYouTubeTime).toHaveBeenCalledTimes(2);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('YouTubePlayer pauses cleanly when poll crosses setStopAtMs boundary', async () => {
  jest.useFakeTimers();
  mockGetYouTubeTime.mockResolvedValue(9.9);
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={30000}
      autoPlay
      onControllerChange={onControllerChange}
    />,
  );
  try {
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });
    const controller = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    controller.setStopAtMs?.(10000);
    await act(async () => { jest.advanceTimersByTime(100); });
    const latestProps = mockYoutubeIframeProps.at(-1);
    expect(latestProps?.play).toBe(false);
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).getPositionMs?.()).toBe(10000);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('YouTubePlayer ignores ad progress, exposes isAdPlaying, guards pre-ready commands, and replays deferred seek when ad ends', async () => {
  jest.useFakeTimers();
  mockGetYouTubeTime.mockResolvedValue(8);
  mockGetYouTubeDuration.mockResolvedValue(15);
  mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=abc123');
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={120000}
      autoPlay
      onControllerChange={onControllerChange}
    />,
  );
  try {
    // Before onReady: loading blocker visible, seekTo queues without calling iframe, play() ignored
    const preReadyCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(preReadyCtrl.isLoading).toBe(true);
    expect(view.getByText('media.loadingVideo')).toBeTruthy();
    await act(async () => {
      preReadyCtrl.seekTo(10000);
    });
    expect(mockYouTubeSeekTo).not.toHaveBeenCalled();

    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });
    expect(mockYouTubeSeekTo).toHaveBeenCalledWith(10, true);
    mockYouTubeSeekTo.mockClear();

    const controller = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    controller.setStopAtMs?.(5000);

    await act(async () => { jest.advanceTimersByTime(100); });
    const duringAdCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(duringAdCtrl.isAdPlaying).toBe(true);
    expect(duringAdCtrl.getPositionMs?.()).toBe(10000);
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);

    // Seek requested while ad is playing should replay when real video resumes
    await act(async () => {
      duringAdCtrl.seekTo(45000);
    });
    await act(async () => { jest.advanceTimersByTime(100); });
    mockYouTubeSeekTo.mockClear();

    // Real video begins, duration matches 120s -> isAdPlaying flips false and replays seekTo(45000)
    mockGetYouTubeDuration.mockResolvedValue(120);
    await act(async () => { jest.advanceTimersByTime(100); });
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).isAdPlaying).toBe(false);
    expect(mockYouTubeSeekTo).toHaveBeenCalledWith(45, true);

    // Mismatched video URL also triggers isAdPlaying & suppresses position updates
    mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=ad999');
    mockGetYouTubeTime.mockResolvedValue(99);
    await act(async () => { jest.advanceTimersByTime(100); });
    const urlAdCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(urlAdCtrl.isAdPlaying).toBe(true);
    expect(urlAdCtrl.getPositionMs?.()).toBe(45000);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('YouTubePlayer detects pre-roll ad via expectedDurationMs on full videos without sourceEndMs', async () => {
  jest.useFakeTimers();
  mockGetYouTubeDuration.mockResolvedValue(293);
  mockGetYouTubeTime.mockResolvedValue(6);
  mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=abc123');
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      expectedDurationMs={293000}
      autoPlay
      onControllerChange={onControllerChange}
    />,
  );
  try {
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });

    // Drop to 15s ad duration right as ad starts
    mockGetYouTubeDuration.mockResolvedValue(15);
    mockGetYouTubeTime.mockResolvedValue(9);
    await act(async () => { jest.advanceTimersByTime(100); });
    const adCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(adCtrl.isAdPlaying).toBe(true);
    expect(adCtrl.getPositionMs?.()).toBe(0);

    // Ad finishes and returns to 293s real video
    mockGetYouTubeDuration.mockResolvedValue(293);
    mockGetYouTubeTime.mockResolvedValue(7);
    await act(async () => { jest.advanceTimersByTime(100); });
    const realCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(realCtrl.isAdPlaying).toBe(false);
    expect(realCtrl.getPositionMs?.()).toBe(7000);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('YouTubePlayer detects bridge ad signal despite main-video metadata and preserves seek/stopAtMs across ad end', async () => {
  jest.useFakeTimers();
  mockGetYouTubeDuration.mockResolvedValue(293);
  mockGetYouTubeTime.mockResolvedValue(0);
  mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=abc123');
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={293000}
      onControllerChange={onControllerChange}
    />,
  );
  try {
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });

    const ctrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    await act(async () => {
      ctrl.seekTo(6140);
      ctrl.setStopAtMs?.(10000);
      ctrl.play();
    });
    mockYouTubeSeekTo.mockClear();

    // Bridge signals pre-roll ad via progressState.allowSeeking=false while API metadata still says 293s + abc123
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onPlaybackQualityChange as (q: string) => void)('__lyreo_ad:1');
    });
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).isAdPlaying).toBe(true);

    // Ad clock crosses 10000ms (12s): must NOT trigger stopAtMs or leak 12000ms position
    mockGetYouTubeTime.mockResolvedValue(12);
    await act(async () => { jest.advanceTimersByTime(100); });
    const midAdCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    expect(midAdCtrl.isAdPlaying).toBe(true);
    expect(midAdCtrl.getPositionMs?.()).toBe(6140);
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);

    // Ad finishes -> PLAYER_STATES.ENDED during ad must keep play=true for main video transition
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onChangeState as (state: string) => void)('ended');
    });
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);

    // Bridge signals ad ended -> replays deferred seekTo(6140); transient PAUSED during post-ad seek must NOT stop play
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onPlaybackQualityChange as (q: string) => void)('__lyreo_ad:0');
    });
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).isAdPlaying).toBe(false);
    expect(mockYouTubeSeekTo).toHaveBeenCalledWith(6.14, true);

    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onChangeState as (state: string) => void)('paused');
    });
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);

    // Main video settles near 6.14s, then plays up to 9.9s and pauses cleanly at stopAtMs=10000
    mockGetYouTubeTime.mockResolvedValue(6.2);
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).getPositionMs?.()).toBe(6200);

    mockGetYouTubeTime.mockResolvedValue(9.9);
    await act(async () => { jest.advanceTimersByTime(100); });
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(false);
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).getPositionMs?.()).toBe(10000);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('YouTubePlayer stays mounted and ready across transient offline flickers without reloading the WebView', async () => {
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={30000}
      isOffline={false}
      onControllerChange={onControllerChange}
    />,
  );
  await act(async () => {
    (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
  });
  const readyCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
  expect(readyCtrl.isLoading).toBe(false);

  await view.rerender(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={30000}
      isOffline
      onControllerChange={onControllerChange}
    />,
  );
  expect(view.getByText('media.youtubeOffline')).toBeTruthy();
  expect(view.getByTestId('mock-youtube-iframe')).toBeTruthy();

  await view.rerender(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={30000}
      isOffline={false}
      onControllerChange={onControllerChange}
    />,
  );
  expect(view.queryByText('media.youtubeOffline')).toBeNull();
  const recoveredCtrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
  expect(recoveredCtrl.isLoading).toBe(false);
  expect(view.getByTestId('mock-youtube-iframe')).toBeTruthy();
  await view.unmount();
});

it('YouTubePlayer resumes playback and seeks back to target sentence after Skip Ad transient PAUSED', async () => {
  jest.useFakeTimers();
  mockGetYouTubeDuration.mockResolvedValue(293);
  mockGetYouTubeTime.mockResolvedValue(0);
  mockGetYouTubeVideoUrl.mockResolvedValue('https://www.youtube.com/watch?v=abc123');
  const onControllerChange = jest.fn();
  const view = await render(
    <YouTubePlayer
      videoId="abc123"
      sourceStartMs={0}
      sourceEndMs={293000}
      onControllerChange={onControllerChange}
    />,
  );
  try {
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onReady as () => void)();
    });
    const ctrl = onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController;
    await act(async () => {
      ctrl.seekTo(12340);
      ctrl.play();
    });
    mockYouTubeSeekTo.mockClear();

    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onPlaybackQualityChange as (q: string) => void)('__lyreo_ad:1');
    });
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).isAdPlaying).toBe(true);

    // Advance past command/seek grace windows (typical 5s ad before Skip Ad becomes clickable).
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });

    // YouTube emits a PAUSED event when the user taps Skip Ad before switching back to the main video.
    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onChangeState as (state: string) => void)('paused');
    });
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(false);

    await act(async () => {
      (mockYoutubeIframeProps.at(-1)?.onPlaybackQualityChange as (q: string) => void)('__lyreo_ad:0');
    });
    expect((onControllerChange.mock.calls.at(-1)?.[0] as PlaybackController).isAdPlaying).toBe(false);
    expect(mockYouTubeSeekTo).toHaveBeenCalledWith(12.34, true);
    expect(mockYoutubeIframeProps.at(-1)?.play).toBe(true);
  } finally {
    await view.unmount();
    jest.useRealTimers();
  }
});

it('keeps the locked thumbnail label accessible in the compact image presentation', async () => {
  const view = await render(<AuthImage locked compactFallback />);
  expect(view.getByLabelText('media.lockedCover')).toBeTruthy();
  expect(view.getByTestId('icon-Lock')).toBeTruthy();
  expect(view.queryByText('media.lockedCover')).toBeNull();
  await view.unmount();

  const preview = await render(
    <AuthImage
      uri="https://core.lyreo.test/api/v1/vocabulary/packs/plus/cover"
      locked
      compactFallback
      accessibilityLabel="Business Plus"
    />,
  );
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(mockExpoImageProps.at(-1)?.source).toEqual(
    expect.objectContaining({
      uri: 'https://core.lyreo.test/api/v1/vocabulary/packs/plus/cover',
      headers: { Authorization: 'Bearer access-token-1' },
    }),
  );
  expect(preview.getByLabelText('Business Plus')).toBeTruthy();
  expect(preview.getByTestId('icon-Lock', { includeHiddenElements: true })).toBeTruthy();
  await preview.unmount();
});

it('AuthImage sends Bearer + ETag headers, retries once on 401, and renders 403/404 fallbacks', async () => {
  const view = await render(
    <AuthImage
      uri="https://core.lyreo.test/api/v1/vocabulary/packs/1/cover"
      etag='"etag-v1"'
      cacheKey="pack-1"
      initials="ly"
    />,
  );

  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

  const firstImageProps = mockExpoImageProps[mockExpoImageProps.length - 1];
  expect(firstImageProps.source).toEqual({
    uri: 'https://core.lyreo.test/api/v1/vocabulary/packs/1/cover',
    headers: {
      Authorization: 'Bearer access-token-1',
      'If-None-Match': '"etag-v1"',
    },
    cacheKey: 'pack-1',
  });

  await act(async () => {
    (firstImageProps.onError as (event: { error: string }) => void)({
      error: 'HTTP status 401',
    });
    await Promise.resolve();
    await Promise.resolve();
  });

  expect(mockRefreshSession).toHaveBeenCalledWith('access-token-1');
  const retriedProps = mockExpoImageProps[mockExpoImageProps.length - 1];
  expect((retriedProps.source as { headers: Record<string, string> }).headers.Authorization).toBe(
    'Bearer access-token-2',
  );
  expect(retriedProps.source).toEqual(expect.objectContaining({ cacheKey: 'pack-1' }));
  expect(retriedProps.recyclingKey).toBe('pack-1');

  await act(async () => {
    (retriedProps.onError as (event: { error: string }) => void)({
      error: 'HTTP status 403',
    });
  });
  expect(view.getByText('media.lockedCover')).toBeTruthy();

  await view.rerender(<AuthImage uri={null} initials="ab" />);
  expect(view.getByText('AB')).toBeTruthy();
  await view.unmount();
});

it('never sends a bearer token to an external image or reuses one when the row changes', async () => {
  const view = await render(<AuthImage uri="https://core.lyreo.test/api/v1/lessons/1/cover" />);
  const old = mockExpoImageProps.at(-1)!;
  expect(old.source).toBeTruthy();
  mockGetValidAccessToken.mockClear();
  mockExpoImageProps.length = 0;
  await view.rerender(<AuthImage uri="https://images.example.test/cover" fallbackVariant="cover" />);
  expect(view.getByLabelText('media.imageUnavailable')).toBeTruthy();
  expect(mockGetValidAccessToken).not.toHaveBeenCalled();
  expect(mockExpoImageProps).toHaveLength(0);
  await act(async () => (old.onError as (event: { error: string }) => void)({ error: '401' }));
  expect(mockRefreshSession).not.toHaveBeenCalled();
  await view.unmount();
});

it('discards a pending image refresh and any late failures after logout', async () => {
  let resolve!: (token: string) => void;
  mockRefreshSession.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  const view = await render(<AuthImage uri="https://core.lyreo.test/api/v1/curriculum/paths/1/cover" />);
  const error = mockExpoImageProps.at(-1)!.onError as (event: { error: string }) => void;
  await act(async () => error({ error: '401' }));
  await act(async () => {
    await runFullPurgePipeline({ reason: 'logout', emitEvent: false });
    resolve('stale');
    error({ error: '401' });
  });
  expect(mockRefreshSession).toHaveBeenCalledTimes(1);
  expect(view.queryByTestId('mock-expo-image')).toBeNull();
  expect(mockExpoImageProps).toHaveLength(1);
  await view.unmount();
});

it('Avatar resolves Core profile photo paths and keeps Bearer tokens on Core origin', async () => {
  const view = await render(<Avatar name="Minh Anh" uri="/api/v1/learner/profile/avatar?v=1" />);
  expect(mockExpoImageProps.at(-1)?.source).toEqual(expect.objectContaining({
    uri: 'https://core.lyreo.test/api/v1/learner/profile/avatar?v=1',
    headers: { Authorization: 'Bearer access-token-1' },
  }));

  mockGetValidAccessToken.mockClear();
  await view.rerender(<Avatar name="Minh Anh" uri="//example.test/photo.png" />);
  expect(view.getByText('MA')).toBeTruthy();
  expect(mockGetValidAccessToken).not.toHaveBeenCalled();
});

it('useAudioRecorder configures AAC .m4a, supports tap/hold recording, and surfaces denied permission settings action', async () => {
  expect(AAC_M4A_RECORDING_OPTIONS.extension).toBe('.m4a');
  expect(AAC_M4A_RECORDING_OPTIONS.android.outputFormat).toBe('mpeg4');
  expect(AAC_M4A_RECORDING_OPTIONS.android.audioEncoder).toBe('aac');
  expect(AAC_M4A_RECORDING_OPTIONS.ios.outputFormat).toBe('aac ');
  expect(AAC_M4A_RECORDING_OPTIONS.sampleRate).toBe(44100);
  expect(AAC_M4A_RECORDING_OPTIONS.numberOfChannels).toBe(1);
  expect(AAC_M4A_RECORDING_OPTIONS.bitRate).toBe(64000);
  expect(AAC_M4A_RECORDING_OPTIONS.isMeteringEnabled).toBe(true);

  const openSettingsSpy = jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  let recorderHandle!: ReturnType<typeof useAudioRecorder>;

  function RecorderHarness({ mode }: { mode: 'tap' | 'hold' }) {
    recorderHandle = useAudioRecorder();
    return <AudioRecorderControl recorder={recorderHandle} mode={mode} />;
  }

  const view = await render(<RecorderHarness mode="tap" />);
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  await fireEvent.press(view.getByRole('button', { name: 'media.tapToRecord' }));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(mockRecorderInstance.prepareToRecordAsync).toHaveBeenCalledWith(
    AAC_M4A_RECORDING_OPTIONS,
  );
  expect(mockRecorderInstance.record).toHaveBeenCalledWith({ forDuration: 60 });

  await act(async () => {
    await recorderHandle.stopRecording();
  });
  expect(recorderHandle.recordingUri).toBe('file:///cache/recording.m4a');
  expect(recorderHandle.createFormDataFactory('audio')?.()).toBeInstanceOf(FormData);

  // Press-and-hold mode
  await view.rerender(<RecorderHarness mode="hold" />);
  const holdButton = view.getByRole('button', { name: 'media.holdToRecord' });
  await fireEvent(holdButton, 'pressIn');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(mockRecorderInstance.record).toHaveBeenCalledTimes(2);
  await fireEvent(holdButton, 'pressOut');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

  // Permission denied surfaces settings button
  mockRequestRecordingPermissionsAsync.mockResolvedValueOnce({
    granted: false,
    status: 'denied',
    canAskAgain: false,
  });
  await fireEvent(holdButton, 'pressIn');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(view.getByText('media.micPermissionDenied')).toBeTruthy();
  await fireEvent.press(view.getByRole('button', { name: 'media.openSettings' }));
  expect(openSettingsSpy).toHaveBeenCalledTimes(1);

  await view.unmount();
  openSettingsSpy.mockRestore();
});

it('useAudioPlayer replays from 0 after completion and aborts stale async loads/plays on pause or unmount', async () => {
  mockPlayerStatus = {
    ...mockPlayerStatus,
    currentTime: 20,
    duration: 20,
    didJustFinish: true,
    playing: false,
  };

  let controller!: ReturnType<typeof useAudioPlayer>;
  function Harness() {
    controller = useAudioPlayer({ sourceUri: 17 });
    return null;
  }

  const view = await render(<Harness />);
  await act(async () => {
    await controller.play();
  });
  expect(mockPlayerInstance.seekTo).toHaveBeenCalledWith(0);
  expect(mockPlayerInstance.play).toHaveBeenCalledTimes(1);

  // Pause while play()'s setAudioModeAsync is pending prevents playback from resuming.
  resetAudioSessionModeForTests();
  let resolveAudioMode!: () => void;
  mockSetAudioModeAsync.mockImplementationOnce(
    () => new Promise<undefined>((resolve) => { resolveAudioMode = () => resolve(undefined); }),
  );
  mockPlayerInstance.play.mockClear();
  let pendingPlay: void | Promise<void>;
  await act(async () => {
    pendingPlay = controller.play();
  });
  await act(async () => {
    controller.pause();
    resolveAudioMode();
    await pendingPlay;
  });
  expect(mockPlayerInstance.play).not.toHaveBeenCalled();
  await view.unmount();

  // Deduplicates setAudioModeAsync and skips setPlaybackRate at normal 1.0x speed.
  resetAudioSessionModeForTests();
  mockSetAudioModeAsync.mockClear();
  mockPlayerInstance.setPlaybackRate.mockClear();
  let rateController!: ReturnType<typeof useAudioPlayer>;
  function RateHarness() {
    rateController = useAudioPlayer({ sourceUri: 21, defaultPlaybackSpeed: 1.0 });
    return null;
  }
  const rateView = await render(<RateHarness />);
  await act(async () => {
    await rateController.play();
    await rateController.play({ fromStart: true });
  });
  expect(mockSetAudioModeAsync).toHaveBeenCalledTimes(1);
  expect(mockPlayerInstance.setPlaybackRate).not.toHaveBeenCalled();
  await rateView.unmount();

  // Unmounting during pending download does not call player.replace afterward.
  let resolveDownload!: (uri: string) => void;
  mockGetCachedAudioUri.mockImplementationOnce(
    () => new Promise<string>((resolve) => { resolveDownload = resolve; }),
  );
  mockPlayerInstance.replace.mockClear();
  function DownloadHarness() {
    useAudioPlayer({ sourceUri: 'https://core.lyreo.test/api/v1/lessons/9/audio' });
    return null;
  }
  const pendingView = await render(<DownloadHarness />);
  await pendingView.unmount();
  await act(async () => {
    resolveDownload('file:///cache/lyreo-media/audio/late.mp3');
    await Promise.resolve();
  });
  expect(mockPlayerInstance.replace).not.toHaveBeenCalled();
});

it('useAudioPlayer keeps the selected sentence when replay starts after the track ends', async () => {
  mockPlayerStatus = { ...mockPlayerStatus, currentTime: 20, didJustFinish: true };
  let controller!: ReturnType<typeof useAudioPlayer>;
  function Harness() {
    controller = useAudioPlayer({ sourceUri: 17 });
    return null;
  }
  const view = await render(<Harness />);
  await act(async () => {
    controller.setLoopRange({ startMs: 4_000, endMs: 6_000 });
    await controller.seekTo(4_000);
    await controller.play();
  });
  expect(mockPlayerInstance.seekTo).toHaveBeenCalledWith(4);
  expect(mockPlayerInstance.seekTo).not.toHaveBeenCalledWith(0);
  expect(mockPlayerInstance.play).toHaveBeenCalled();
  await view.unmount();
});

it('useAudioRecorder restores allowsRecording=false on prepare failure, unmount, and forDuration auto-stop', async () => {
  let recorderHandle!: ReturnType<typeof useAudioRecorder>;
  function RecorderHarness() {
    recorderHandle = useAudioRecorder();
    return null;
  }

  mockRecorderInstance.prepareToRecordAsync.mockRejectedValueOnce(new Error('prepare boom'));
  const view = await render(<RecorderHarness />);
  mockSetAudioModeAsync.mockClear();
  await act(async () => {
    await recorderHandle.startRecording();
  });
  expect(recorderHandle.isRecording).toBe(false);
  expect(recorderHandle.error?.code).toBe('unknown');
  expect(mockSetAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({
    allowsRecording: false,
  }));

  // Simulate active recording followed by native forDuration auto-stop.
  mockRecorderState = { ...mockRecorderState, isRecording: true, durationMillis: 2500 };
  await act(async () => {
    await recorderHandle.startRecording();
  });
  expect(recorderHandle.isRecording).toBe(true);

  mockSetAudioModeAsync.mockClear();
  mockRecorderState = { ...mockRecorderState, isRecording: false, durationMillis: 60000 };
  await view.rerender(<RecorderHarness />);
  expect(recorderHandle.isRecording).toBe(false);
  expect(recorderHandle.recordingUri).toBe('file:///cache/recording.m4a');
  expect(mockSetAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({
    allowsRecording: false,
  }));

  // Unmounting while actively recording stops recorder and restores playback audio mode.
  mockRecorderState = { ...mockRecorderState, isRecording: true, durationMillis: 1200 };
  await act(async () => {
    await recorderHandle.startRecording();
  });
  mockRecorderInstance.stop.mockClear();
  mockSetAudioModeAsync.mockClear();
  await view.unmount();
  await act(async () => {
    await Promise.resolve();
  });
  expect(mockRecorderInstance.stop).toHaveBeenCalled();
  expect(mockSetAudioModeAsync).toHaveBeenLastCalledWith(expect.objectContaining({
    allowsRecording: false,
  }));
});

it('useAudioRecorder ignores stale isRecording=false and durationMillis when starting a second take', async () => {
  let recorderHandle!: ReturnType<typeof useAudioRecorder>;
  function ReRecordHarness() {
    recorderHandle = useAudioRecorder({ maxDurationSeconds: 15 });
    return null;
  }

  mockRecorderState = { ...mockRecorderState, isRecording: false, durationMillis: 15_200, metering: -18 };
  const view = await render(<ReRecordHarness />);
  mockRecorderInstance.stop.mockClear();

  await act(async () => {
    const started = await recorderHandle.startRecording();
    expect(started).toBe(true);
  });
  await view.rerender(<ReRecordHarness />);

  // Must remain recording and report 0ms instead of stopping immediately on stale previous state.
  expect(recorderHandle.isRecording).toBe(true);
  expect(recorderHandle.durationMs).toBe(0);
  expect(mockRecorderInstance.stop).not.toHaveBeenCalled();

  // Once native confirms recording=true, live duration resumes and subsequent native stop completes take #2.
  mockRecorderState = { ...mockRecorderState, isRecording: true, durationMillis: 1_100 };
  await view.rerender(<ReRecordHarness />);
  expect(recorderHandle.isRecording).toBe(true);
  expect(recorderHandle.durationMs).toBe(1_100);

  await view.unmount();
});

it('useAudioPlayer suppresses stale didJustFinish across source replace until newly loaded', async () => {
  mockPlayerStatus = {
    ...mockPlayerStatus,
    isLoaded: true,
    playing: false,
    currentTime: 0,
    duration: 10,
    didJustFinish: false,
  };
  let controller!: ReturnType<typeof useAudioPlayer>;
  function QueueTrackHarness({ sourceUri }: { sourceUri: string }) {
    controller = useAudioPlayer({ sourceUri });
    return null;
  }

  const view = await render(<QueueTrackHarness sourceUri="file:///cache/clip-1.mp3" />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(controller.didJustFinish).toBe(false);

  // Clip 1 finishes normally.
  mockPlayerStatus = {
    ...mockPlayerStatus,
    isLoaded: true,
    playing: false,
    currentTime: 10,
    duration: 10,
    didJustFinish: true,
  };
  await view.rerender(<QueueTrackHarness sourceUri="file:///cache/clip-1.mp3" />);
  expect(controller.didJustFinish).toBe(true);

  // Switch to clip 2 while ExoPlayer status briefly still reports stale isLoaded: true & didJustFinish: true.
  mockPlayerStatus = {
    ...mockPlayerStatus,
    isLoaded: true,
    playing: false,
    currentTime: 24,
    duration: 24,
    didJustFinish: true,
  };
  await view.rerender(<QueueTrackHarness sourceUri="file:///cache/clip-2.mp3" />);
  await act(async () => {
    await Promise.resolve();
  });
  expect(mockPlayerInstance.replace).toHaveBeenCalledWith('file:///cache/clip-2.mp3');
  expect(controller.isLoading).toBe(true);
  expect(controller.positionMs).toBe(0);
  expect(controller.didJustFinish).toBe(false);
  mockPlayerInstance.play.mockClear();
  await act(async () => {
    await controller.play();
  });
  expect(mockPlayerInstance.play).not.toHaveBeenCalled();

  // Once clip 2 settles loaded with didJustFinish: false and later finishes cleanly, it emits true again.
  mockPlayerStatus = {
    ...mockPlayerStatus,
    isLoaded: true,
    didJustFinish: false,
    currentTime: 0,
    duration: 12,
  };
  await view.rerender(<QueueTrackHarness sourceUri="file:///cache/clip-2.mp3" />);
  expect(controller.didJustFinish).toBe(false);

  mockPlayerStatus = {
    ...mockPlayerStatus,
    isLoaded: true,
    didJustFinish: true,
    currentTime: 12,
    duration: 12,
  };
  await view.rerender(<QueueTrackHarness sourceUri="file:///cache/clip-2.mp3" />);
  expect(controller.didJustFinish).toBe(true);

  await act(async () => {
    await controller.seekTo(2000);
  });
  await view.rerender(<QueueTrackHarness sourceUri="file:///cache/clip-2.mp3" />);
  expect(controller.getPositionMs?.()).toBe(2000);
  expect(controller.didJustFinish).toBe(false);

  await view.unmount();
});

it('Shadowing clears an in-flight take when switching sentences before native stop resolves', async () => {
  let handle!: ReturnType<typeof useAudioRecorder>;
  const finished = jest.fn();
  const submit = jest.fn();
  function Session({ sentenceId }: { sentenceId: string }) {
    handle = useAudioRecorder({ onRecordingComplete: finished });
    return <ShadowingRecorderDock recorder={handle} recordingMode="tap"
      isSubmitting={false} submitHasError={false} submitDisabled={false} onReRecord={jest.fn()}
      onSubmit={() => submit(sentenceId, handle.createFormDataFactory()?.())} />;
  }

  let finishStop!: () => void;
  mockRecorderInstance.stop.mockImplementationOnce(() => new Promise<undefined>(resolve => {
    finishStop = () => resolve(undefined);
  }));
  const screen = await render(<Session sentenceId="first" />);
  await act(async () => { await handle.startRecording(); });
  expect(handle.isRecording).toBe(true);
  let pending!: Promise<string | null>;
  await act(async () => {
    // ShadowingPractice.resetSentenceUi stops asynchronously, clears, then selects the next sentence.
    pending = handle.stopRecording();
    handle.clearRecording();
  });
  await screen.rerender(<Session sentenceId="second" />);
  let restorePlayback!: () => void;
  mockSetAudioModeAsync.mockImplementationOnce(() => new Promise<undefined>(resolve => {
    restorePlayback = () => resolve(undefined);
  }));
  await act(async () => { finishStop(); });
  expect(handle.isRecording).toBe(false);
  // The native mic has stopped, but playback mode is not restored yet.
  await act(async () => { expect(await handle.startRecording()).toBe(false); });
  await act(async () => { restorePlayback(); await pending; });
  const staleSubmit = screen.queryByText('lessons.shadowing.submitRecording');
  if (staleSubmit) await fireEvent.press(staleSubmit);
  expect(submit).not.toHaveBeenCalled();
  expect(handle.recordingUri).toBeNull();
  expect(handle.createFormDataFactory()).toBeNull();
  expect(finished).not.toHaveBeenCalled();

  await act(async () => { await handle.startRecording(); });
  await act(async () => { await handle.stopRecording(); });
  await fireEvent.press(screen.getByText('lessons.shadowing.submitRecording'));
  expect(submit).toHaveBeenCalledWith('second', expect.any(FormData));
  expect(finished).toHaveBeenCalledTimes(1);
  await screen.unmount();
});

it('Shadowing does not start a microphone after release while permission is still pending', async () => {
  let grant!: () => void;
  mockRequestRecordingPermissionsAsync.mockImplementationOnce(() => new Promise(resolve => {
    grant = () => resolve({ granted: true, status: 'granted', canAskAgain: true });
  }));
  function Session() {
    const handle = useAudioRecorder();
    return <ShadowingRecorderDock recorder={handle} recordingMode="hold"
      isSubmitting={false} submitHasError={false} submitDisabled={false}
      onReRecord={jest.fn()} onSubmit={jest.fn()} />;
  }
  const screen = await render(<Session />);
  const hold = screen.getByRole('button', { name: 'media.holdToRecord' });
  await fireEvent(hold, 'pressIn');
  await fireEvent(hold, 'pressOut');
  await act(async () => { grant(); });
  expect(mockRecorderInstance.record).not.toHaveBeenCalled();
  await screen.unmount();
});
