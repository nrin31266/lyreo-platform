import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { createRevisionQueue, type RevisionQueue } from '@/api/revision-queue';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import type { PracticeLaunch, PracticeStartInput } from '@/navigation/vocabulary-practice-route';
import type { PracticeMode } from './study-types';
import type { PracticeFeedback } from './practice-types';
import {
  checkPracticeQuestion,
  createPracticeSession,
  getPracticeSession,
  listPracticeSessions,
  savePracticeAnswers,
  submitPracticeSession,
  switchPracticeSessionMode,
} from './study-practice-api';
import {
  clearPracticeDraft,
  readPracticeDraft,
  writePracticeDraft,
} from './study-practice-draft-store';
import { stripLockedPracticeAnswers, validateEntrySliceCoverage } from './study-practice-helpers';
import type { PracticeSaveState, StandardPracticeSession } from './study-practice-types';

function feedbackMapFromSession(session: StandardPracticeSession | null): Record<string, PracticeFeedback> {
  const map: Record<string, PracticeFeedback> = {};
  for (const item of session?.checkedFeedback ?? []) {
    map[item.questionId] = item;
  }
  return map;
}

function lockedSetFromSession(session: StandardPracticeSession | null): Set<string> {
  const set = new Set<string>();
  for (const q of session?.questions ?? []) {
    if (q.checked || q.gaveUp) set.add(q.id);
  }
  for (const item of session?.checkedFeedback ?? []) {
    set.add(item.questionId);
  }
  return set;
}

function sameRecord(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => a[k] === b[k]);
}

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function useVocabularyPracticeSession(launch: PracticeLaunch | null) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const baseUrl = useMemo(() => resolveBaseUrl(), []);

  const [session, setSession] = useState<StandardPracticeSession | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [checkedFeedbackById, setCheckedFeedbackById] = useState<Record<string, PracticeFeedback>>({});
  const [lockedIds, setLockedIds] = useState<Set<string>>(() => new Set());
  const [status, setStatus] = useState<'setup' | 'loading' | 'ready' | 'error'>(() => {
    if (!launch) return 'error';
    if (launch.kind === 'RESUME' || launch.input.autoStart) return 'loading';
    return 'setup';
  });
  const [loadError, setLoadError] = useState<unknown>(null);
  const [saveState, setSaveState] = useState<PracticeSaveState>(() =>
    onlineManager.isOnline() ? 'idle' : 'offline',
  );
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);

  const sessionRef = useRef<StandardPracticeSession | null>(session);
  sessionRef.current = session;
  const answersRef = useRef<Record<string, string>>(answers);
  answersRef.current = answers;
  const lockedRef = useRef<Set<string>>(lockedIds);
  lockedRef.current = lockedIds;
  const queueRef = useRef<RevisionQueue<Record<string, string>, StandardPracticeSession> | null>(null);
  const createKeyRef = useRef<string>(generateIdempotencyKey());
  const activeSessionIdRef = useRef<string | null>(null);

  const applyServerSession = useCallback(
    (incoming: StandardPracticeSession, localDraft?: Record<string, string> | null) => {
      const nextLocked = lockedSetFromSession(incoming);
      const mergedAnswers = { ...(incoming.answers ?? {}) };
      if (localDraft) {
        for (const [qid, val] of Object.entries(localDraft)) {
          if (!nextLocked.has(qid) && typeof val === 'string') {
            mergedAnswers[qid] = val;
          }
        }
      }
      sessionRef.current = incoming;
      lockedRef.current = nextLocked;
      answersRef.current = mergedAnswers;
      setSession(incoming);
      setLockedIds(nextLocked);
      setAnswers(mergedAnswers);
      setCheckedFeedbackById(feedbackMapFromSession(incoming));
      queueRef.current?.setRevision(incoming.revision);
    },
    [],
  );

  // Initialize RevisionQueue whenever a new OPEN session is loaded.
  useEffect(() => {
    const current = session;
    if (!current || current.status !== 'OPEN') {
      queueRef.current?.dispose();
      queueRef.current = null;
      activeSessionIdRef.current = null;
      return;
    }
    if (activeSessionIdRef.current === current.id && queueRef.current) {
      queueRef.current.setRevision(current.revision);
      return;
    }

    queueRef.current?.dispose();
    activeSessionIdRef.current = current.id;

    const queue = createRevisionQueue<Record<string, string>, StandardPracticeSession>({
      initialRevision: current.revision,
      debounceMs: 600,
      purgeKey: `vocab-practice-${current.id}`,
      transformPayload: (draft) => {
        const s = sessionRef.current;
        if (!s) return null;
        return stripLockedPracticeAnswers(s.questions, draft, lockedRef.current);
      },
      send: async (payload, revision, signal) => {
        setSaveState(onlineManager.isOnline() ? 'saving' : 'offline');
        setSaveError(null);
        return savePracticeAnswers(client, current.id, revision, payload, signal);
      },
      onRevisionAdvanced: (_revision, serverView) => {
        const nextLocked = lockedSetFromSession(serverView);
        sessionRef.current = serverView;
        lockedRef.current = nextLocked;
        setSession(serverView);
        setLockedIds(nextLocked);
        setCheckedFeedbackById((prev) => ({ ...prev, ...feedbackMapFromSession(serverView) }));
        setSaveState('saved');
        setSaveError(null);
      },
      onStaleRevision: async () => {
        const fresh = await getPracticeSession(client, current.id);
        const nextLocked = lockedSetFromSession(fresh);
        const merged = { ...fresh.answers };
        for (const [qid, val] of Object.entries(answersRef.current)) {
          if (!nextLocked.has(qid) && typeof val === 'string') {
            merged[qid] = val;
          }
        }
        sessionRef.current = fresh;
        lockedRef.current = nextLocked;
        answersRef.current = merged;
        setSession(fresh);
        setLockedIds(nextLocked);
        setAnswers(merged);
        setCheckedFeedbackById(feedbackMapFromSession(fresh));
        return fresh.revision;
      },
      onStateConflict: (error) => {
        setSaveState('error');
        setSaveError(error);
        void getPracticeSession(client, current.id)
          .then((fresh) => applyServerSession(fresh))
          .catch(() => undefined);
      },
      onError: (error) => {
        if (error instanceof ApiError && error.kind === 'aborted') return;
        if (!onlineManager.isOnline() || (error instanceof ApiError && error.kind === 'network')) {
          setSaveState('offline');
        } else if (error instanceof ApiError && error.kind === 'rateLimited') {
          setSaveState('rateLimited');
        } else {
          setSaveState('error');
        }
        if (error instanceof ApiError) setSaveError(error);
      },
    });
    queueRef.current = queue;

    return () => {
      queue.dispose();
      if (queueRef.current === queue) queueRef.current = null;
    };
  }, [applyServerSession, client, session?.id, session?.status]);

  const startSession = useCallback(
    async (input: PracticeStartInput, signal?: AbortSignal) => {
      setStatus('loading');
      setLoadError(null);
      try {
        let sessionResult: StandardPracticeSession | null = null;
        if (!input.entryIds?.length) {
          try {
            const scopeParams =
              input.scope.type === 'UNIT'
                ? { unitId: input.scope.id }
                : { packId: input.scope.id };
            const existing = await listPracticeSessions(
              client,
              { ...scopeParams, status: 'OPEN', page: 0, size: 10 },
              signal,
            );
            const reusable = existing.items.find(
              (item) =>
                item.status === 'OPEN'
                && item.mode !== 'GUESS_WORD'
                && Date.parse(item.expiresAt) > Date.now()
                && (input.scope.type === 'PACK' ? !item.unitId : item.unitId === input.scope.id),
            );
            if (reusable) {
              const full = await getPracticeSession(client, reusable.id, signal);
              const hasProgress =
                Object.keys(full.answers ?? {}).length > 0
                || (full.checkedFeedback?.length ?? 0) > 0
                || full.questions.some((q) => Boolean(q.checked || q.gaveUp));
              const sameConfig =
                full.mode === input.mode
                && !input.modes?.length
                && full.questions.length <= input.limit;

              if (sameConfig) {
                sessionResult = full;
              } else if (!hasProgress) {
                sessionResult = await switchPracticeSessionMode(
                  client,
                  full.id,
                  {
                    mode: input.mode,
                    ...(input.modes?.length ? { modes: input.modes } : {}),
                    limit: input.limit,
                    revision: full.revision,
                  },
                  generateIdempotencyKey(),
                  signal,
                );
              }
            }
          } catch {
            // Fall through cleanly to creating a fresh session if lookup/switch fails.
          }
        }
        const created =
          sessionResult ?? (await createPracticeSession(client, input, createKeyRef.current, signal));
        if (input.entryIds && !validateEntrySliceCoverage(created, input.entryIds)) {
          throw new ApiError({ kind: 'validation', code: 'INCOMPLETE_SLICE' });
        }
        applyServerSession(created);
        setStatus('ready');
        void queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }).catch(() => undefined);
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(err);
        setStatus('error');
      }
    },
    [applyServerSession, client, queryClient],
  );

  const loadSession = useCallback(
    async (sessionId: string, signal?: AbortSignal) => {
      setStatus('loading');
      setLoadError(null);
      try {
        const [loaded, local] = await Promise.all([
          getPracticeSession(client, sessionId, signal),
          readPracticeDraft(learnerId, baseUrl, sessionId),
        ]);
        if (loaded.status === 'OPEN' && local && !sameRecord(local.answers, loaded.answers)) {
          applyServerSession(loaded, local.answers);
          setStatus('ready');
          queueRef.current?.enqueue(local.answers);
        } else {
          applyServerSession(loaded);
          setStatus('ready');
        }
      } catch (err) {
        if (signal?.aborted) return;
        setLoadError(err);
        setStatus('error');
      }
    },
    [applyServerSession, baseUrl, client, learnerId],
  );

  // Initial mount effect when RESUME or autoStart CREATE
  useEffect(() => {
    createKeyRef.current = generateIdempotencyKey();
    if (!launch) {
      setStatus('error');
      return;
    }
    const controller = new AbortController();
    if (launch.kind === 'RESUME') {
      void loadSession(launch.sessionId, controller.signal);
    } else if (launch.input.autoStart) {
      void startSession(launch.input, controller.signal);
    } else {
      setSession(null);
      setStatus('setup');
    }
    return () => controller.abort();
  }, [launch, loadSession, startSession]);

  const setQuestionAnswer = useCallback(
    (questionId: string, value: string) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN' || lockedRef.current.has(questionId)) return;
      const next = { ...answersRef.current };
      if (!value) {
        delete next[questionId];
      } else {
        next[questionId] = value;
      }
      answersRef.current = next;
      setAnswers(next);
      void writePracticeDraft(learnerId, baseUrl, current.id, next).catch(() => undefined);
      if (onlineManager.isOnline()) {
        setSaveState('saving');
      } else {
        setSaveState('offline');
      }
      queueRef.current?.enqueue(next);
    },
    [baseUrl, learnerId],
  );

  const checkOrGiveUp = useCallback(
    async (questionId: string, giveUp: boolean, answerOverride?: string) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN' || checkingId || submitting) return;
      if (!giveUp && answerOverride !== undefined) {
        const updatedDraft = { ...answersRef.current, [questionId]: answerOverride };
        answersRef.current = updatedDraft;
        setAnswers(updatedDraft);
      }
      setCheckingId(questionId);
      setCheckError(null);
      try {
        const flushed = queueRef.current
          ? await queueRef.current.flush()
          : { revision: current.revision };
        const answer = answerOverride ?? answersRef.current[questionId];
        const res = await checkPracticeQuestion(
          client,
          current.id,
          questionId,
          {
            revision: flushed.revision,
            giveUp,
            ...(giveUp ? {} : { answer: answer ?? '' }),
          },
          generateIdempotencyKey(),
        );
        queueRef.current?.setRevision(res.revision);
        const nextLocked = new Set(lockedRef.current);
        nextLocked.add(questionId);
        lockedRef.current = nextLocked;
        setLockedIds(nextLocked);

        const nextAnswers = { ...answersRef.current };
        if (giveUp) {
          delete nextAnswers[questionId];
        } else if (res.learnerAnswer !== null) {
          nextAnswers[questionId] = res.learnerAnswer;
        }
        answersRef.current = nextAnswers;
        setAnswers(nextAnswers);

        const feedback: PracticeFeedback = {
          ...res,
          baseTerm: res.baseTerm ?? res.correctAnswer ?? '',
          correctAnswer: res.correctAnswer ?? res.baseTerm ?? '',
        };
        setCheckedFeedbackById((prev) => ({ ...prev, [questionId]: feedback }));
        setSession((prev) =>
          prev
            ? {
                ...prev,
                revision: res.revision,
                answers: nextAnswers,
                questions: prev.questions.map((q) =>
                  q.id === questionId ? { ...q, checked: true, gaveUp: res.gaveUp } : q,
                ),
              }
            : prev,
        );
        void writePracticeDraft(learnerId, baseUrl, current.id, nextAnswers).catch(() => undefined);
      } catch (err) {
        setCheckError(err);
        if (err instanceof ApiError && err.status === 409) {
          void getPracticeSession(client, current.id)
            .then((fresh) => applyServerSession(fresh))
            .catch(() => undefined);
        }
      } finally {
        setCheckingId(null);
      }
    },
    [applyServerSession, baseUrl, checkingId, client, learnerId, submitting],
  );

  const submit = useCallback(async () => {
    const current = sessionRef.current;
    if (!current || current.status !== 'OPEN' || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const flushed = queueRef.current
        ? await queueRef.current.flush()
        : { revision: current.revision };
      const submitted = await submitPracticeSession(
        client,
        current.id,
        flushed.revision,
        generateIdempotencyKey(),
      );
      applyServerSession(submitted);
      await clearPracticeDraft(learnerId, baseUrl, current.id).catch(() => undefined);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.packs() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.pack(submitted.packId) }),
        ...(submitted.unitId
          ? [queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.unit(submitted.unitId) })]
          : []),
        queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.curriculum.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.gamification.all() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.analytics.overview() }),
      ]).catch(() => undefined);
    } catch (err) {
      setSubmitError(err);
      if (err instanceof ApiError && err.status === 409) {
        void getPracticeSession(client, current.id)
          .then((fresh) => applyServerSession(fresh))
          .catch(() => undefined);
      }
    } finally {
      setSubmitting(false);
    }
  }, [applyServerSession, baseUrl, client, learnerId, queryClient, submitting]);

  const flushBeforeLeave = useCallback(async () => {
    try {
      await queueRef.current?.flush();
    } catch {
      // Local AsyncStorage draft remains safe if offline.
    }
  }, []);

  const switchMode = useCallback(
    async (mode: PracticeMode, limit?: number): Promise<StandardPracticeSession | null> => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN') return null;
      const flushed = queueRef.current
        ? await queueRef.current.flush().catch(() => ({ revision: sessionRef.current?.revision ?? current.revision }))
        : { revision: current.revision };
      queueRef.current?.dispose();
      queueRef.current = null;
      activeSessionIdRef.current = null;
      const updated = await switchPracticeSessionMode(
        client,
        current.id,
        {
          mode,
          ...(limit !== undefined ? { limit } : {}),
          ...(mode === 'GUESS_WORD' ? { interactionVersion: 2 } : {}),
          revision: flushed.revision,
        },
        generateIdempotencyKey(),
      );
      await clearPracticeDraft(learnerId, baseUrl, current.id).catch(() => undefined);
      if (mode !== 'GUESS_WORD') {
        applyServerSession(updated);
        setSaveState('idle');
        setSaveError(null);
        setCheckError(null);
        setSubmitError(null);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }).catch(() => undefined);
      return updated;
    },
    [applyServerSession, baseUrl, client, learnerId, queryClient],
  );

  const resetToSetup = useCallback(() => {
    queueRef.current?.dispose();
    queueRef.current = null;
    createKeyRef.current = generateIdempotencyKey();
    setSession(null);
    setAnswers({});
    setCheckedFeedbackById({});
    setLockedIds(new Set());
    setSaveState('idle');
    setSaveError(null);
    setCheckError(null);
    setSubmitError(null);
    setStatus('setup');
  }, []);

  return {
    session,
    status,
    loadError,
    answers,
    lockedIds,
    checkedFeedbackById,
    saveState,
    saveError,
    checkingId,
    checkError,
    submitting,
    submitError,
    startSession,
    reload: () => {
      if (sessionRef.current) return loadSession(sessionRef.current.id);
      if (launch?.kind === 'RESUME') return loadSession(launch.sessionId);
      if (launch?.kind === 'CREATE') return startSession(launch.input);
      return Promise.resolve();
    },
    setQuestionAnswer,
    checkQuestion: (qid: string, answerOverride?: string) => checkOrGiveUp(qid, false, answerOverride),
    giveUpQuestion: (qid: string) => checkOrGiveUp(qid, true),
    submit,
    switchMode,
    flushBeforeLeave,
    resetToSetup,
  };
}
