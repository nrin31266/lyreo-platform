import {
  AudioModule,
  AudioQuality,
  IOSOutputFormat,
  type RecordingInput,
  type RecordingOptions,
  useAudioPlayer as useExpoAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder as useExpoAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import { ensurePlaybackAudioMode, ensureRecordingAudioMode } from './audio-session';
import {
  appendMeteringSample,
  createAudioFormDataFactory,
  DEFAULT_MAX_RECORDING_SECONDS,
  MAX_RECORDING_BYTES,
  type RecordingValidationResult,
  validateRecordingFile,
  validateRecordingSize,
} from './recorder-utils';
import type { MediaErrorInfo } from './types';

export {
  createAudioFormDataFactory,
  DEFAULT_MAX_RECORDING_SECONDS,
  MAX_RECORDING_BYTES,
  validateRecordingFile,
  validateRecordingSize,
};

export const AAC_M4A_RECORDING_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1,
  bitRate: 64000,
  isMeteringEnabled: true,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MEDIUM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/mp4',
    bitsPerSecond: 64000,
  },
};

export type MicPermissionStatus = 'undetermined' | 'granted' | 'denied';

export type UseAudioRecorderOptions = {
  maxDurationSeconds?: number;
  maxBytes?: number;
  onRecordingComplete?: (uri: string, validation: RecordingValidationResult) => void;
};

export type AudioRecorderController = {
  isRecording: boolean;
  durationMs: number;
  maxDurationSeconds: number;
  meteringLevels: number[];
  recordingUri: string | null;
  fileSizeBytes: number | null;
  permissionStatus: MicPermissionStatus;
  canAskAgain: boolean;
  error: MediaErrorInfo | null;
  isPreviewPlaying: boolean;
  previewPositionMs: number;
  previewDurationMs: number;
  availableInputs?: RecordingInput[];
  selectedInputUid?: string | null;
  selectInput?: (uid: string) => void;
  refreshInputs?: () => void;
  startRecording: () => Promise<boolean>;
  stopRecording: () => Promise<string | null>;
  clearRecording: () => void;
  togglePreview: () => Promise<void>;
  stopPreview: () => void;
  openSettings: () => Promise<void>;
  createFormDataFactory: (partName?: string) => (() => FormData) | null;
};

export function useAudioRecorder(
  options: UseAudioRecorderOptions = {},
): AudioRecorderController {
  const maxDurationSeconds = options.maxDurationSeconds ?? DEFAULT_MAX_RECORDING_SECONDS;
  const maxBytes = options.maxBytes ?? MAX_RECORDING_BYTES;
  const onRecordingComplete = options.onRecordingComplete;

  const recorder = useExpoAudioRecorder(AAC_M4A_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(recorder, 100);

  const previewPlayer = useExpoAudioPlayer(null, { updateInterval: 100 });
  const previewStatus = useAudioPlayerStatus(previewPlayer);

  const [permissionStatus, setPermissionStatus] = useState<MicPermissionStatus>('undetermined');
  const [canAskAgain, setCanAskAgain] = useState(true);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [fileSizeBytes, setFileSizeBytes] = useState<number | null>(null);
  const [meteringLevels, setMeteringLevels] = useState<number[]>([]);
  const [error, setError] = useState<MediaErrorInfo | null>(null);
  const [localRecordingFlag, setLocalRecordingFlag] = useState(false);
  const [availableInputs, setAvailableInputs] = useState<RecordingInput[]>([]);
  const [selectedInputUid, setSelectedInputUid] = useState<string | null>(null);
  const selectedInputUidRef = useRef<string | null>(null);

  // Clearing a take (e.g. changing sentences) retires it even if native stop
  // or file validation resolves after the next sentence is already visible.
  const takeGeneration = useRef(0);
  const stoppingRef = useRef(false);
  const startingRef = useRef(false);
  const stopRequestedDuringStartRef = useRef(false);
  const isRecordingRef = useRef(false);
  const mountedRef = useRef(true);
  const recordingStartedRef = useRef(false);
  const sawNativeRecordingRef = useRef(false);
  const recordingStartedAtRef = useRef(0);
  const durationMs = localRecordingFlag && !sawNativeRecordingRef.current
    ? 0
    : Math.max(0, Math.round(recorderState.durationMillis ?? 0));
  const isRecording = Boolean(recorderState.isRecording || localRecordingFlag);
  isRecordingRef.current = isRecording;

  useEffect(() => {
    if (localRecordingFlag && recorderState.isRecording) {
      sawNativeRecordingRef.current = true;
    }
  }, [localRecordingFlag, recorderState.isRecording]);

  const restorePlaybackAudioMode = useCallback(() => {
    return ensurePlaybackAudioMode(true).catch(() => undefined);
  }, []);

  const refreshInputs = useCallback(() => {
    try {
      const raw = typeof (recorder as { getAvailableInputs?: () => RecordingInput[] }).getAvailableInputs === 'function'
        ? (recorder as { getAvailableInputs: () => RecordingInput[] }).getAvailableInputs()
        : [];
      const unique = Array.isArray(raw)
        ? raw.filter((item, idx, arr) => Boolean(item?.uid) && arr.findIndex((other) => other.uid === item.uid) === idx)
        : [];
      if (unique.length > 0 || Platform.OS !== 'web') {
        if (mountedRef.current) setAvailableInputs(unique);
        return;
      }
    } catch {
      // Native inputs may not be available before audio mode / permission initialization.
    }
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      void navigator.mediaDevices.enumerateDevices().then((devices) => {
        if (!mountedRef.current) return;
        const inputs: RecordingInput[] = devices
          .filter((device) => device.kind === 'audioinput' && device.deviceId)
          .map((device) => ({
            uid: device.deviceId,
            name: device.label || 'Microphone',
            type: device.deviceId === 'default' ? 'Default' : 'External',
          }));
        setAvailableInputs(inputs);
      }).catch(() => undefined);
    }
  }, [recorder]);

  const selectInput = useCallback((uid: string) => {
    selectedInputUidRef.current = uid;
    setSelectedInputUid(uid);
    try {
      (recorder as { setInput?: (id: string) => void }).setInput?.(uid);
    } catch {
      // Native setInput may apply once prepared.
    }
  }, [recorder]);

  useEffect(() => {
    refreshInputs();
    void AudioModule.getRecordingPermissionsAsync()
      .then((perm) => {
        setPermissionStatus(perm.granted ? 'granted' : perm.status === 'denied' ? 'denied' : 'undetermined');
        setCanAskAgain(perm.canAskAgain);
        if (perm.granted) refreshInputs();
      })
      .catch(() => undefined);
  }, [refreshInputs]);

  useEffect(() => {
    if (!isRecording) return;
    setMeteringLevels((prev) => appendMeteringSample(prev, recorderState.metering));
  }, [isRecording, recorderState.durationMillis, recorderState.metering]);

  const stopRecording = useCallback(async (): Promise<string | null> => {
    if (startingRef.current) {
      stopRequestedDuringStartRef.current = true;
      return null;
    }
    if (stoppingRef.current || !isRecordingRef.current) {
      return recordingUri;
    }
    const generation = takeGeneration.current;
    stoppingRef.current = true;
    recordingStartedRef.current = false;
    sawNativeRecordingRef.current = false;
    recordingStartedAtRef.current = 0;

    try {
      await recorder.stop();
      isRecordingRef.current = false;
      if (mountedRef.current) setLocalRecordingFlag(false);
      await restorePlaybackAudioMode();

      if (!mountedRef.current || generation !== takeGeneration.current) return null;
      const uri = recorder.uri ?? recorderState.url ?? null;
      if (!uri) {
        if (mountedRef.current) setError({ code: 'unknown', message: 'Missing recording URI' });
        return null;
      }

      const validation = await validateRecordingFile(uri, { maxBytes });
      if (!mountedRef.current || generation !== takeGeneration.current) return null;
      if (!validation.valid) {
        if (mountedRef.current) {
          sawNativeRecordingRef.current = false;
          recordingStartedAtRef.current = 0;
          setRecordingUri(null);
          setFileSizeBytes(validation.sizeBytes);
          setError({
            code: validation.reason === 'tooLarge' ? 'recordingTooLarge' : 'unknown',
            message:
              validation.reason === 'tooLarge'
                ? 'Recording exceeds maximum allowed size'
                : 'Recording file is empty or missing',
          });
        }
        return null;
      }

      if (mountedRef.current) {
        setError(null);
        setRecordingUri(uri);
        setFileSizeBytes(validation.sizeBytes);
        previewPlayer.replace(uri);
        onRecordingComplete?.(uri, validation);
      }
      return uri;
    } catch (err) {
      isRecordingRef.current = false;
      await restorePlaybackAudioMode();
      if (mountedRef.current) {
        setLocalRecordingFlag(false);
        if (generation !== takeGeneration.current) return null;
        setError({
          code: 'unknown',
          message: err instanceof Error ? err.message : 'Recording failed',
        });
      }
      return null;
    } finally {
      stoppingRef.current = false;
    }
  }, [maxBytes, onRecordingComplete, previewPlayer, recorder, recorderState.url, recordingUri, restorePlaybackAudioMode]);

  useEffect(() => {
    if (!isRecording || startingRef.current || stoppingRef.current) return;
    // Wait until native recorder has transitioned to isRecording: true for the current take
    // so stale durationMillis/isRecording=false from the previous recording cannot stop take #2.
    if (!sawNativeRecordingRef.current) return;
    const elapsedMs = Date.now() - recordingStartedAtRef.current;
    const hitLimit = elapsedMs >= 500 && durationMs >= maxDurationSeconds * 1000;
    const nativeAutoStopped = recordingStartedRef.current
      && localRecordingFlag
      && !recorderState.isRecording;
    if (hitLimit || nativeAutoStopped) {
      void stopRecording();
    }
  }, [durationMs, isRecording, localRecordingFlag, maxDurationSeconds, recorderState.isRecording, stopRecording]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        refreshInputs();
      } else {
        if (isRecordingRef.current) {
          void stopRecording();
        }
        try {
          previewPlayer.pause();
        } catch {
          // Ignore if player already released.
        }
      }
    });
    return () => {
      subscription?.remove();
    };
  }, [previewPlayer, refreshInputs, stopRecording]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      stopRequestedDuringStartRef.current = true;
      recordingStartedRef.current = false;
      if (isRecordingRef.current) {
        void recorder.stop().catch(() => undefined);
      }
      void restorePlaybackAudioMode();
      try {
        previewPlayer.pause();
      } catch {
        // Ignore if player already released.
      }
    };
  }, [previewPlayer, recorder, restorePlaybackAudioMode]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (!mountedRef.current || startingRef.current || stoppingRef.current || isRecordingRef.current) {
      return false;
    }
    startingRef.current = true;
    stopRequestedDuringStartRef.current = false;
    recordingStartedRef.current = false;
    sawNativeRecordingRef.current = false;
    recordingStartedAtRef.current = 0;
    setError(null);

    try {
      const perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!mountedRef.current) return false;
      setCanAskAgain(perm.canAskAgain);
      if (!perm.granted) {
        setPermissionStatus('denied');
        setError({ code: 'permissionDenied' });
        return false;
      }
      setPermissionStatus('granted');

      if (!mountedRef.current || stopRequestedDuringStartRef.current) {
        return false;
      }

      try {
        previewPlayer.pause();
      } catch {
        // Ignore preview pause error.
      }

      sawNativeRecordingRef.current = false;
      recordingStartedAtRef.current = 0;
      setRecordingUri(null);
      setFileSizeBytes(null);
      setMeteringLevels([]);

      await ensureRecordingAudioMode();

      if (!mountedRef.current || stopRequestedDuringStartRef.current) {
        await restorePlaybackAudioMode();
        return false;
      }

      await recorder.prepareToRecordAsync(AAC_M4A_RECORDING_OPTIONS);
      if (!mountedRef.current || stopRequestedDuringStartRef.current) {
        await restorePlaybackAudioMode();
        return false;
      }

      refreshInputs();
      if (selectedInputUidRef.current) {
        try {
          (recorder as { setInput?: (id: string) => void }).setInput?.(selectedInputUidRef.current);
        } catch {
          // Fall back to system default input if selected device was unplugged.
        }
      }

      recorder.record({ forDuration: maxDurationSeconds });
      recordingStartedRef.current = true;
      recordingStartedAtRef.current = Date.now();
      isRecordingRef.current = true;
      setLocalRecordingFlag(true);

      if (stopRequestedDuringStartRef.current) {
        startingRef.current = false;
        await stopRecording();
        return false;
      }

      return true;
    } catch (err) {
      isRecordingRef.current = false;
      recordingStartedRef.current = false;
      await restorePlaybackAudioMode();
      if (mountedRef.current) {
        setLocalRecordingFlag(false);
        setError({
          code: 'unknown',
          message: err instanceof Error ? err.message : 'Unable to start recording',
        });
      }
      return false;
    } finally {
      startingRef.current = false;
      stopRequestedDuringStartRef.current = false;
    }
  }, [maxDurationSeconds, previewPlayer, recorder, restorePlaybackAudioMode, stopRecording]);

  const clearRecording = useCallback(() => {
    takeGeneration.current += 1;
    if (startingRef.current) stopRequestedDuringStartRef.current = true;
    try {
      previewPlayer.pause();
      previewPlayer.replace(null);
    } catch {
      // Ignore cleanup errors.
    }
    sawNativeRecordingRef.current = false;
    recordingStartedAtRef.current = 0;
    setRecordingUri(null);
    setFileSizeBytes(null);
    setMeteringLevels([]);
    setError(null);
  }, [previewPlayer]);

  const togglePreview = useCallback(async () => {
    if (!recordingUri) return;
    if (previewStatus.playing) {
      previewPlayer.pause();
      return;
    }
    await ensurePlaybackAudioMode().catch(() => undefined);
    if (previewStatus.didJustFinish) {
      await previewPlayer.seekTo(0);
    }
    previewPlayer.play();
  }, [previewPlayer, previewStatus.didJustFinish, previewStatus.playing, recordingUri]);

  const stopPreview = useCallback(() => {
    try {
      previewPlayer.pause();
    } catch {
      // Ignore if player already released.
    }
  }, [previewPlayer]);

  const openSettings = useCallback(async () => {
    await Linking.openSettings();
  }, []);

  const createFormDataFactory = useCallback(
    (partName: string = 'audio') => {
      if (!recordingUri) return null;
      return createAudioFormDataFactory(recordingUri, partName);
    },
    [recordingUri],
  );

  const previewPositionMs = Number.isFinite(previewStatus.currentTime)
    ? Math.max(0, Math.round(previewStatus.currentTime * 1000))
    : 0;
  const previewDurationMs = Number.isFinite(previewStatus.duration)
    ? Math.max(0, Math.round(previewStatus.duration * 1000))
    : 0;

  return {
    isRecording,
    durationMs,
    maxDurationSeconds,
    meteringLevels,
    recordingUri,
    fileSizeBytes,
    permissionStatus,
    canAskAgain,
    error,
    isPreviewPlaying: Boolean(previewStatus.playing),
    previewPositionMs,
    previewDurationMs,
    availableInputs,
    selectedInputUid,
    selectInput,
    refreshInputs,
    startRecording,
    stopRecording,
    clearRecording,
    togglePreview,
    stopPreview,
    openSettings,
    createFormDataFactory,
  };
}
