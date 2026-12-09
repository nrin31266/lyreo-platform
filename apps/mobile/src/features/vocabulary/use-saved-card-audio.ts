import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { ApiError } from '@/api/errors';
import { useSession } from '@/auth/use-session';
import { getMobileEnv } from '@/config/env';
import { useLearnerPreferences } from '@/features/preferences/use-learner-preferences';
import { AudioCacheError, getCachedAudioUri } from '@/media/audio-cache';
import { useAudioPlayer } from '@/media/use-audio-player';

export function useSavedCardAudio(allowed = true) {
  const session = useSession();
  const { preferences } = useLearnerPreferences();
  const auth = useMemo(
    () => ({
      getValidAccessToken: session.getValidAccessToken,
      refreshSession: session.refreshSession,
      invalidateSession: session.invalidateSession,
    }),
    [session.getValidAccessToken, session.refreshSession, session.invalidateSession],
  );

  const [isFocused, setIsFocused] = useState(false);
  const [selected, setSelected] = useState<{ cardId: string; uri: string; generation: number } | null>(null);
  const [preparingCardId, setPreparingCardId] = useState<string | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  const generation = useRef(0);
  const active = useRef(false);
  const autoplay = useRef<number | null>(null);
  const permitted = useRef(allowed);
  const foreground = useRef(AppState.currentState !== 'background' && AppState.currentState !== 'inactive');
  permitted.current = allowed;

  const player = useAudioPlayer({
    sourceUri: allowed ? selected?.uri ?? null : null,
    isFocused: isFocused && allowed,
    defaultPlaybackSpeed: preferences.defaultPlaybackSpeed,
    updateInterval: 250,
    keepAudioSessionActive: true,
  });
  const playerRef = useRef(player);
  useEffect(() => {
    playerRef.current = player;
  }, [player]);

  const stop = useCallback(() => {
    generation.current += 1;
    autoplay.current = null;
    try {
      playerRef.current.pause();
    } catch {
      /* Native player may have unmounted. */
    }
    setSelected(null);
    setPreparingCardId(null);
    setFailure(null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      setIsFocused(true);
      return () => {
        active.current = false;
        setIsFocused(false);
        stop();
      };
    }, [stop]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      foreground.current = state === 'active';
      if (!foreground.current) stop();
    });
    return () => {
      generation.current += 1;
      subscription.remove();
    };
  }, [stop]);

  useEffect(() => {
    if (!allowed) stop();
  }, [allowed, stop]);

  useEffect(() => {
    if (
      !selected ||
      preparingCardId ||
      !allowed ||
      !isFocused ||
      !active.current ||
      !foreground.current ||
      generation.current !== selected.generation ||
      autoplay.current !== selected.generation ||
      player.localUri !== selected.uri ||
      player.isLoading ||
      player.error
    ) {
      return;
    }
    autoplay.current = null;
    void Promise.resolve(playerRef.current.play()).catch((error) => {
      if (generation.current === selected.generation) setFailure(error);
    });
  }, [allowed, isFocused, player.error, player.isLoading, player.localUri, preparingCardId, selected]);

  const playOrToggle = useCallback(
    async (cardId: string, audioUrl: string | null, assetId: string | null, replay = false) => {
      if (!audioUrl || !active.current || !foreground.current || !permitted.current) return;
      if (selected?.cardId === cardId && !failure && !playerRef.current.error) {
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
      try {
        playerRef.current.pause();
      } catch {
        /* Native player may have unmounted. */
      }
      setFailure(null);
      setPreparingCardId(cardId);
      try {
        const uri = await getCachedAudioUri(`${getMobileEnv().coreApiUrl}${audioUrl}`, auth, {
          cacheKey: `saved-card:${cardId}:${assetId ?? 'audio'}`,
          downloadTimeoutMs: 30_000,
        });
        if (current !== generation.current || !active.current || !foreground.current || !permitted.current) return;
        autoplay.current = current;
        setSelected({ cardId, uri, generation: current });
      } catch (error) {
        if (current !== generation.current) return;
        if (error instanceof AudioCacheError) {
          setFailure(
            new ApiError({
              kind:
                error.status === 403
                  ? 'forbidden'
                  : error.kind === 'network'
                    ? 'network'
                    : error.kind === 'rateLimited'
                      ? 'rateLimited'
                      : 'server',
              status: error.status,
              retryAfterSeconds: error.retryAfterSeconds,
            }),
          );
        } else {
          setFailure(error);
        }
      } finally {
        if (current === generation.current) setPreparingCardId(null);
      }
    },
    [auth, failure, selected],
  );

  const activeError = failure ?? player.error;
  const isForbidden = activeError instanceof ApiError && activeError.status === 403;

  return {
    playOrToggle,
    stop,
    currentCardId: preparingCardId ?? selected?.cardId ?? null,
    isLoading: preparingCardId !== null || player.isLoading,
    isPlaying: player.isPlaying,
    error: activeError,
    isForbidden,
    canPlay: allowed && isFocused && active.current && foreground.current,
  };
}
