import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { AppState } from 'react-native';
import { ApiError } from '@/api/errors';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { AudioCacheError, getCachedAudioUri } from '@/media/audio-cache';
import { useAudioPlayer } from '@/media/use-audio-player';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { protectedEntryMedia } from './study-presentation';
import type { EntryAudioSlot, StudyEntry } from './study-types';

export function useVocabularyAudio(entry: StudyEntry, allowed: boolean, speedOverride?: number) {
  const session = useSession(), { preferences } = useLearnerPreferences();
  const auth = useMemo(() => ({ getValidAccessToken: session.getValidAccessToken, refreshSession: session.refreshSession, invalidateSession: session.invalidateSession }), [session.getValidAccessToken, session.refreshSession, session.invalidateSession]);
  const [isFocused, setIsFocused] = useState(false), [selected, setSelected] = useState<{ slot: EntryAudioSlot; uri: string; generation: number } | null>(null);
  const [preparing, setPreparing] = useState<EntryAudioSlot | null>(null), [failure, setFailure] = useState<unknown>(null);
  const generation = useRef(0), active = useRef(false), autoplay = useRef<number | null>(null), permitted = useRef(allowed);
  const foreground = useRef(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  permitted.current = allowed;
  const effectiveSpeed = speedOverride ?? preferences.defaultPlaybackSpeed;
  const player = useAudioPlayer({
    sourceUri: allowed ? selected?.uri ?? null : null,
    isFocused: isFocused && allowed,
    defaultPlaybackSpeed: effectiveSpeed,
    updateInterval: 250,
    keepAudioSessionActive: true,
  });
  const playerRef = useRef(player);
  useEffect(() => { playerRef.current = player; }, [player]);
  const stop = useCallback(() => {
    generation.current += 1; autoplay.current = null;
    try { playerRef.current.pause(); } catch { /* Native player may already have unmounted. */ }
    setSelected(null); setPreparing(null); setFailure(null);
  }, []);
  useFocusEffect(useCallback(() => {
    active.current = true; setIsFocused(true);
    return () => { active.current = false; setIsFocused(false); stop(); };
  }, [stop]));
  useEffect(() => {
    stop();
    const subscription = AppState.addEventListener('change', state => { foreground.current = state === 'active'; if (!foreground.current) stop(); });
    return () => { generation.current += 1; subscription.remove(); };
  }, [entry.id, entry.revision, stop]);
  useEffect(() => { if (!allowed) stop(); }, [allowed, stop]);
  useEffect(() => {
    if (!selected || preparing || !allowed || !isFocused || !active.current || !foreground.current || generation.current !== selected.generation
      || autoplay.current !== selected.generation || player.localUri !== selected.uri || player.isLoading || player.error) return;
    autoplay.current = null;
    void Promise.resolve(playerRef.current.play()).catch(error => { if (generation.current === selected.generation) setFailure(error); });
  }, [allowed, isFocused, player.error, player.isLoading, player.localUri, preparing, selected]);
  const toggle = useCallback(async (slot: EntryAudioSlot, replay = false) => {
    const endpoint = protectedEntryMedia(entry, slot);
    if (!endpoint || !active.current || !foreground.current || !permitted.current) return;
    if (selected?.slot === slot && !failure && !playerRef.current.error) {
      try {
        if (replay) {
          await playerRef.current.play({ fromStart: true });
        } else if (playerRef.current.isPlaying) {
          playerRef.current.pause();
        } else {
          await playerRef.current.play();
        }
      } catch (error) {
        setFailure(error);
      }
      return;
    }
    const current = ++generation.current;
    autoplay.current = null;
    try { playerRef.current.pause(); } catch { /* Native player may already have unmounted. */ }
    setFailure(null);
    setPreparing(slot);
    try {
      const uri = await getCachedAudioUri(`${getMobileEnv().coreApiUrl}${endpoint}`, auth, {
        cacheKey: `vocabulary:${entry.id}:${entry.revision}:${entry[`${slot}Id`]}`, downloadTimeoutMs: 30_000,
      });
      if (current !== generation.current || !active.current || !foreground.current || !permitted.current) return;
      autoplay.current = current; setSelected({ slot, uri, generation: current });
    } catch (error) {
      if (current !== generation.current) return;
      setFailure(error instanceof AudioCacheError ? new ApiError({ kind: error.kind === 'network' ? 'network' : error.kind === 'rateLimited' ? 'rateLimited' : 'server', status: error.status, retryAfterSeconds: error.retryAfterSeconds }) : error);
    } finally { if (current === generation.current) setPreparing(null); }
  }, [auth, entry, failure, selected]);
  // A pronunciation intent never selects example audio and never toggles an existing clip off.
  const playPronunciation = useCallback(() => {
    const slots = preferences.preferredAccent?.toUpperCase() === 'UK' ? ['ukAudio', 'usAudio'] as const : ['usAudio', 'ukAudio'] as const;
    const slot = slots.find(value => protectedEntryMedia(entry, value));
    return slot ? toggle(slot, true) : Promise.resolve();
  }, [entry, preferences.preferredAccent, toggle]);
  return { toggle, playPronunciation, stop, setRate: player.setRate, canPlay: allowed && isFocused && active.current && foreground.current,
    currentSlot: preparing ?? selected?.slot, isLoading: preparing !== null || player.isLoading, isPlaying: player.isPlaying, error: failure ?? player.error };
}
