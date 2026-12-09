import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import type { GuessLaunch } from '@/navigation/vocabulary-guess-route';
import { matchesGuessLaunch } from './guess-presentation';
import { getPracticeCoordinator } from './practice-session-store';
import { invalidatePracticeProgress } from './practice-queries';
import type { GuessSession } from './practice-types';
import { PracticeRecoveryError, type PracticeRecord, type PracticeSessionCoordinator } from './practice-session-coordinator';

/** Presentation observes confirmed snapshots, never a Query refetch or an optimistic revision. */
export function useGuessSession(launch: GuessLaunch) {
  const client = useApiClient(), cache = useQueryClient(), gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : null;
  const coordinator = useMemo(() => learnerId ? getPracticeCoordinator(learnerId, getMobileEnv().coreApiUrl, client) : null, [client, learnerId]);
  const [session, setSession] = useState<GuessSession | null>(null), [record, setRecord] = useState<PracticeRecord | null>(null);
  const [busy, setBusy] = useState(true), [ready, setReady] = useState(false), [error, setError] = useState<unknown>(null);
  const [owner, setOwner] = useState(learnerId);
  const active = useRef(false), epoch = useRef(0), lock = useRef(false), tail = useRef<Promise<void>>(Promise.resolve());
  const wanted = useRef<string | null>(launch.kind === 'RESUME' ? launch.sessionId : null);
  const launchRef = useRef(launch); launchRef.current = launch;
  useEffect(() => {
    setSession(null); setRecord(null); setError(null); setReady(false); setOwner(learnerId);
    wanted.current = launchRef.current.kind === 'RESUME' ? launchRef.current.sessionId : null;
  }, [learnerId]);
  const accept = useCallback((value: GuessSession | null) => {
    if (value && matchesGuessLaunch(value, launchRef.current)) { wanted.current = value.id; setSession(value); }
    else if (value && launchRef.current.kind === 'RESUME' && value.id === launchRef.current.sessionId) throw new PracticeRecoveryError('INCOMPLETE_SCOPE');
  }, []);
  const schedule = useCallback((work: (c: PracticeSessionCoordinator) => Promise<GuessSession | null | void>, bootstrap = false) => {
    if (!coordinator || !active.current || (!bootstrap && lock.current)) return Promise.resolve();
    const generation = epoch.current;
    lock.current = true; setBusy(true); if (bootstrap) setReady(false);
    const current = () => active.current && generation === epoch.current;
    const task = tail.current.catch(() => undefined).then(async () => {
      if (!current()) return;
      setError(null);
      try { const value = await work(coordinator); if (current() && value) accept(value); }
      catch (failure) { if (current()) setError(failure); }
      finally {
        if (current()) {
          try { const journal = await coordinator.inspect(); if (current()) { setRecord(journal); setReady(true); } }
          catch (failure) { if (current()) { setError(failure); setReady(false); } }
          if (current()) { lock.current = false; setBusy(false); }
        }
      }
    });
    tail.current = task;
    return task;
  }, [accept, coordinator]);
  const refresh = useCallback(() => schedule(async c => {
    const journal = await c.inspect();
    if (!active.current) return;
    if (journal?.pending) {
      // Inspect remains available even when the server is offline or the session is now hidden.
      const restored = await c.restore();
      return restored?.session;
    }
    return wanted.current ? c.load(wanted.current) : null;
  }, true), [schedule]);
  useFocusEffect(useCallback(() => {
    active.current = true; epoch.current++;
    void refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') { active.current = false; epoch.current++; coordinator?.suspend(); }
      else if (!active.current) { active.current = true; epoch.current++; void refresh(); }
    });
    return () => { active.current = false; epoch.current++; coordinator?.suspend(); listener.remove(); };
  }, [coordinator, refresh]));
  const submitted = session?.status === 'SUBMITTED' ? session : null;
  useEffect(() => { if (submitted) void invalidatePracticeProgress(cache, submitted).catch(() => undefined); }, [cache, submitted]);
  const scopedRecord = owner === learnerId ? record : null, pending = scopedRecord?.pending ?? null;
  return { session: owner === learnerId ? session : null, record: scopedRecord, pending, busy, ready: owner === learnerId && ready, error: owner === learnerId ? error : null, refresh,
    start: async (limit: number) => {
      if (launch.kind !== 'CREATE') return;
      await schedule(async c => c.start({ ...launch.input, limit }));
      void cache.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }).catch(() => undefined);
    },
    hint: (id: string) => schedule(c => c.hint(id)),
    check: (id: string, answer: string) => schedule(c => c.check(id, answer)),
    giveUp: (id: string) => schedule(c => c.giveUp(id)),
    submit: () => schedule(c => c.submit()),
    recover: () => schedule(c => c.recover()),
    acknowledge: () => schedule(c => c.acknowledgeRejection()),
    abandon: () => schedule(c => c.abandonExpiredCreate()),
    resumeLast: () => schedule(async c => record?.sessionId ? c.load(record.sessionId) : null),
    clearSessionId: (sessionId: string) => schedule(c => c.clearSessionId(sessionId)),
    newSession: () => { if (!lock.current && !pending) { wanted.current = null; setSession(null); setError(null); } },
    suspend: () => coordinator?.suspend(),
  };
}
