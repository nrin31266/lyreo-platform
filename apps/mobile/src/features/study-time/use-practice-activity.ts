import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as apiProvider from '@/api/api-provider';
import type { ApiClient } from '@/api/client';
import { useModalOverlayActive } from '@/components/ui/modal-overlay';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import type { PlaybackController } from '@/media/types';
import { flushPendingStudyTime, practiceWriter } from './practice-store';
import { createStudyWindow } from './study-window';

function useSafeApiClient(): ApiClient | null {
  if (typeof apiProvider.useOptionalApiClient === 'function') {
    return apiProvider.useOptionalApiClient();
  }
  try {
    return apiProvider.useApiClient();
  } catch {
    return null;
  }
}

// Scope controls lifetime only. No content, keypresses, session or route identifiers
// leave the screen. Call the returned function only for deliberate practice actions.
export function usePracticeActivity(
  scope: string | undefined, player?: PlaybackController | null, recordingMs?: number,
) {
  const client = useSafeApiClient();
  const gate = useOptionalLearnerGate();
  const owner = gate?.status === 'ready' && gate.onboarded ? gate.me.id : undefined;
  const blocked = useModalOverlayActive();
  const meter = useRef<ReturnType<typeof createStudyWindow> | null>(null);
  const foreground = useRef(false);
  const playing = Boolean(player?.isPlaying && !player.isLoading && !player.isAdPlaying &&
    !player.hasEnded && !player.error && recordingMs == null);
  const recording = recordingMs != null;
  const subscribe = player?.subscribePosition;

  // Window focus belongs to the route, not a particular card, recorder or player.
  // A new scope can arrive under Android's notification drawer while AppState is
  // still 'active'; it must wait for the matching focus event to resume counting.
  useFocusEffect(useCallback(() => {
    let focused = true;
    function sync() {
      foreground.current = focused && AppState.currentState === 'active';
      if (!foreground.current) meter.current?.pause();
    }
    sync();
    const change = AppState.addEventListener('change', sync);
    // Android notification drawer / screen lock may blur without leaving 'active'.
    const blur = AppState.addEventListener('blur', () => { focused = false; sync(); });
    const focus = AppState.addEventListener('focus', () => { focused = true; sync(); });
    return () => {
      foreground.current = false;
      change.remove();
      blur.remove();
      focus.remove();
    };
  }, []));

  useFocusEffect(useCallback(() => {
    if (!owner || !scope || blocked) return;
    const window = createStudyWindow(practiceWriter(owner, client));
    meter.current = window;
    return () => {
      meter.current = null;
      window.pause();
      void flushPendingStudyTime(client, owner, true);
    };
  }, [owner, scope, blocked, client]));

  const observe = useCallback<ReturnType<typeof createStudyWindow>['observe']>((kind, value) => {
    if (foreground.current) meter.current?.observe(kind, value);
  }, []);

  useFocusEffect(useCallback(() => {
    if (!owner || !scope || blocked || (!playing && !recording)) return;
    const unsubscribe = playing && subscribe ? subscribe(position => observe('play', position)) : null;
    return () => {
      unsubscribe?.();
      meter.current?.pause();
    };
  }, [owner, scope, blocked, playing, recording, subscribe, observe]));

  const position = playing && !subscribe ? player?.positionMs : undefined;
  useEffect(() => {
    if (position != null) observe('play', position);
  }, [position, observe]);
  useEffect(() => {
    if (recordingMs != null) observe('record', recordingMs);
  }, [recordingMs, observe]);
  return useCallback(() => observe('answer'), [observe]);
}
