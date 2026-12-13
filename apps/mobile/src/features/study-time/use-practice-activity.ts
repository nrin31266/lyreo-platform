import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { useModalOverlayActive } from '@/components/ui/modal-overlay';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import type { PlaybackController } from '@/media/types';
import { practiceWriter } from './practice-store';
import { createStudyWindow } from './study-window';

// Scope controls lifetime only. No content, keypresses, session or route identifiers
// leave the screen. Call the returned function only for deliberate practice actions.
export function usePracticeActivity(
  scope: string | undefined, player?: PlaybackController | null, recordingMs?: number,
) {
  const gate = useOptionalLearnerGate();
  const owner = gate?.status === 'ready' && gate.onboarded ? gate.me.id : undefined;
  const blocked = useModalOverlayActive();
  const meter = useRef<ReturnType<typeof createStudyWindow> | null>(null);
  const playing = Boolean(player?.isPlaying && !player.isLoading && !player.isAdPlaying &&
    !player.hasEnded && !player.error && recordingMs == null);
  const recording = recordingMs != null;
  const subscribe = player?.subscribePosition;

  useFocusEffect(useCallback(() => {
    if (!owner || !scope || blocked) return;
    const window = createStudyWindow(practiceWriter(owner));
    let focused = true;
    function sync() {
      meter.current = focused && AppState.currentState === 'active' ? window : null;
      if (!meter.current) window.pause();
    }
    sync();
    const change = AppState.addEventListener('change', sync);
    // Android notification drawer / screen lock may blur without leaving 'active'.
    const blur = AppState.addEventListener('blur', () => { focused = false; sync(); });
    const focus = AppState.addEventListener('focus', () => { focused = true; sync(); });
    return () => {
      meter.current = null;
      change.remove();
      blur.remove();
      focus.remove();
      window.pause();
    };
  }, [owner, scope, blocked]));

  useFocusEffect(useCallback(() => {
    if (!owner || !scope || blocked || (!playing && !recording)) return;
    const unsubscribe = playing && subscribe ? subscribe(position => meter.current?.observe('play', position)) : null;
    return () => {
      unsubscribe?.();
      meter.current?.pause();
    };
  }, [owner, scope, blocked, playing, recording, subscribe]));

  const position = playing && !subscribe ? player?.positionMs : undefined;
  useEffect(() => {
    if (position != null) meter.current?.observe('play', position);
  }, [position]);
  useEffect(() => {
    if (recordingMs != null) meter.current?.observe('record', recordingMs);
  }, [recordingMs]);
  return useCallback(() => meter.current?.observe('answer'), []);
}
