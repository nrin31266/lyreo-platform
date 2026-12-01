import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { AudioCacheError, getCachedAudioUri } from '@/media/audio-cache';
import { useAudioPlayer } from '@/media/use-audio-player';
import { getLexiconPlayback } from './api';
import { protectedPronunciationEndpoint } from './presentation';
import type { LexiconPlayback, LexiconRecording } from './types';

type Selected = { id: string; fileUri: string; descriptor: LexiconPlayback; generation: number };
type Failure = { id: string; error: unknown };

export function usePronunciationPlayback(entryId: string) {
  const client = useApiClient();
  const session = useSession();
  const auth = useMemo(() => ({
    getValidAccessToken: session.getValidAccessToken,
    refreshSession: session.refreshSession,
    invalidateSession: session.invalidateSession,
  }), [session.getValidAccessToken, session.refreshSession, session.invalidateSession]);
  const [selected, setSelected] = useState<Selected | null>(null);
  const [preparingId, setPreparingId] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const generation = useRef(0);
  const [isFocused, setIsFocused] = useState(false);
  const focused = useRef(false);
  const request = useRef<AbortController | null>(null);
  const autoplay = useRef<number | null>(null);
  const player = useAudioPlayer({ sourceUri: selected?.fileUri ?? null, isFocused });
  const playerRef = useRef(player);
  useEffect(() => { playerRef.current = player; }, [player]);

  const stop = useCallback(() => {
    generation.current += 1;
    autoplay.current = null;
    request.current?.abort();
    request.current = null;
    try { playerRef.current.pause(); } catch { /* Native player may already be released during unmount. */ }
    setSelected(null);
    setPreparingId(null);
    setFailure(null);
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    setIsFocused(true);
    return () => { focused.current = false; setIsFocused(false); stop(); };
  }, [stop]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => { if (state !== 'active') stop(); });
    return () => subscription.remove();
  }, [stop]);

  useEffect(() => {
    // Compare exact cached file identity: an old player's loaded URI can never autoplay a new selection.
    if (!selected || autoplay.current !== selected.generation || generation.current !== selected.generation
      || !focused.current || preparingId || player.localUri !== selected.fileUri || player.isLoading || player.error) return;
    autoplay.current = null;
    void Promise.resolve(playerRef.current.play()).catch(error => {
      if (generation.current === selected.generation) setFailure({ id: selected.id, error });
    });
  }, [selected, preparingId, player.localUri, player.isLoading, player.error]);

  const toggle = useCallback(async (recording: LexiconRecording) => {
    if (!protectedPronunciationEndpoint(entryId, recording) || !focused.current) return;
    if (selected?.id === recording.id && !failure && !playerRef.current.error) {
      try {
        if (playerRef.current.isPlaying) playerRef.current.pause();
        else await playerRef.current.play();
      } catch (error) { setFailure({ id: recording.id, error }); }
      return;
    }
    stop();
    const current = generation.current;
    const controller = new AbortController();
    request.current = controller;
    setPreparingId(recording.id);
    try {
      const descriptor = await getLexiconPlayback(client, entryId, recording.id, controller.signal);
      if (current !== generation.current || !focused.current) return;
      const endpoint = protectedPronunciationEndpoint(entryId, { id: recording.id, audioEndpoint: descriptor.audioEndpoint });
      if (!endpoint) throw new ApiError({ kind: 'server', code: 'AUDIO_RESPONSE_INVALID' });
      // Only a verified Core endpoint reaches the shared authenticated cache. Never recording.audioUrl.
      const fileUri = await getCachedAudioUri(`${getMobileEnv().coreApiUrl}${endpoint}`, auth, {
        cacheKey: `lexicon:${entryId}:${recording.id}:${descriptor.audioVersion}`,
        downloadTimeoutMs: 30_000,
      });
      if (current !== generation.current || !focused.current) return;
      autoplay.current = current;
      setSelected({ id: recording.id, fileUri, descriptor, generation: current });
    } catch (error) {
      if (current !== generation.current || controller.signal.aborted) return;
      const normalized = error instanceof AudioCacheError
        ? new ApiError({ kind: error.kind === 'network' ? 'network' : error.kind === 'rateLimited' ? 'rateLimited' : 'server', status: error.status, retryAfterSeconds: error.retryAfterSeconds }) : error;
      setFailure({ id: recording.id, error: normalized });
    } finally {
      if (current === generation.current) { setPreparingId(null); request.current = null; }
    }
  }, [auth, client, entryId, failure, selected, stop]);

  return {
    toggle, stop, selected,
    currentId: preparingId ?? selected?.id ?? failure?.id ?? null,
    isLoading: preparingId !== null || player.isLoading,
    isPlaying: player.isPlaying,
    error: failure?.error ?? player.error,
  };
}
