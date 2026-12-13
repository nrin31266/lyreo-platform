import { setAudioModeAsync } from 'expo-audio';

type AudioSessionModeKind = 'none' | 'playback' | 'recording';

export const PLAYBACK_AUDIO_MODE = {
  allowsRecording: false,
  playsInSilentMode: true,
  shouldPlayInBackground: false,
  interruptionMode: 'doNotMix' as const,
  interruptionModeAndroid: 'doNotMix' as const,
};

export const RECORDING_AUDIO_MODE = {
  allowsRecording: true,
  playsInSilentMode: true,
  shouldPlayInBackground: false,
  interruptionMode: 'doNotMix' as const,
  interruptionModeAndroid: 'doNotMix' as const,
};

let currentMode: AudioSessionModeKind = 'none';
let pendingKind: AudioSessionModeKind | null = null;
let inFlightPromise: Promise<void> | null = null;

async function applyAudioMode(kind: Exclude<AudioSessionModeKind, 'none'>, force: boolean): Promise<void> {
  if (!force && currentMode === kind) {
    return;
  }
  if (!force && pendingKind === kind && inFlightPromise) {
    return inFlightPromise;
  }
  const mode = kind === 'recording' ? RECORDING_AUDIO_MODE : PLAYBACK_AUDIO_MODE;
  pendingKind = kind;
  const promise = setAudioModeAsync(mode)
    .then(() => {
      currentMode = kind;
    })
    .finally(() => {
      if (inFlightPromise === promise) {
        inFlightPromise = null;
        pendingKind = null;
      }
    });
  inFlightPromise = promise;
  return promise;
}

/**
 * Returns true when playback audio mode is already active natively.
 */
export function isPlaybackAudioModeReady(): boolean {
  return currentMode === 'playback';
}

/**
 * Ensures playback audio mode is active without redundant native session renegotiation between clips.
 */
export function ensurePlaybackAudioMode(force = false): Promise<void> {
  return applyAudioMode('playback', force);
}

/**
 * Switches audio session to recording mode and invalidates cached playback state.
 */
export function ensureRecordingAudioMode(): Promise<void> {
  return applyAudioMode('recording', true);
}

/**
 * Resets cached audio session mode for unit test isolation.
 */
export function resetAudioSessionModeForTests(): void {
  currentMode = 'none';
  pendingKind = null;
  inFlightPromise = null;
}
