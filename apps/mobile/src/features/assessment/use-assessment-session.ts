import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { createRevisionQueue, type RevisionQueue } from '@/api/revision-queue';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import {
  checkAssessmentQuestion,
  getAssessmentSession,
  saveAssessmentAnswers,
  submitAssessmentSession,
} from './assessment-api';
import {
  type AssessmentDraftMeta,
  clearAssessmentDraft,
  readAssessmentDraft,
  writeAssessmentDraft,
} from './assessment-draft-store';
import { invalidateAfterAssessmentSubmit } from './assessment-queries';
import type {
  AssessmentFeedback,
  AssessmentQuestionView,
  AssessmentSessionView,
} from './assessment-types';

function feedbackMapFromSession(
  view: AssessmentSessionView | null,
): Record<string, AssessmentFeedback> {
  const list = view?.checkedFeedback ?? [];
  const next: Record<string, AssessmentFeedback> = {};
  for (const item of list) {
    next[item.id] = item;
  }
  return next;
}

export type AssessmentSaveState =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'offline'
  | 'rateLimited'
  | 'error';

export function sanitizeAssessmentAnswers(
  questions: ReadonlyArray<AssessmentQuestionView>,
  answers: Record<string, string>,
): Record<string, string> {
  const validOptionsByQuestion = new Map<string, Set<string>>();
  for (const question of questions) {
    validOptionsByQuestion.set(
      question.id,
      new Set(question.options.map((option) => option.key)),
    );
  }
  const clean: Record<string, string> = {};
  for (const [questionId, optionKey] of Object.entries(answers)) {
    const allowed = validOptionsByQuestion.get(questionId);
    if (allowed && allowed.has(optionKey)) {
      clean[questionId] = optionKey;
    }
  }
  return clean;
}

function sameAnswers(a: Record<string, string>, b: Record<string, string>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((key) => a[key] === b[key]);
}

function resolveBaseUrl(): string {
  try {
    return getMobileEnv().coreApiUrl;
  } catch {
    return 'default';
  }
}

export function useAssessmentSessionController(
  initialSession: AssessmentSessionView | null,
  options?: { debounceMs?: number },
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : 'anonymous';
  const baseUrl = useMemo(() => resolveBaseUrl(), []);
  const debounceMs = options?.debounceMs ?? 600;

  const [session, setSession] = useState<AssessmentSessionView | null>(initialSession);
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    initialSession ? sanitizeAssessmentAnswers(initialSession.questions, initialSession.answers ?? {}) : {},
  );
  const [checkedFeedbackById, setCheckedFeedbackById] = useState<Record<string, AssessmentFeedback>>(
    () => feedbackMapFromSession(initialSession),
  );
  const [checkingQuestionId, setCheckingQuestionId] = useState<string | null>(null);
  const [checkError, setCheckError] = useState<unknown>(null);
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() => new Set());
  const [saveState, setSaveState] = useState<AssessmentSaveState>(() =>
    onlineManager.isOnline() ? 'idle' : 'offline',
  );
  const [saveError, setSaveError] = useState<ApiError | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown>(null);
  const [draftMeta, setDraftMeta] = useState<AssessmentDraftMeta>({});
  const [hydratedId, setHydratedId] = useState<string | null>(null);
  const metaRef = useRef<AssessmentDraftMeta>({});
  const submittingRef = useRef(false);
  const initialRef = useRef(initialSession);
  initialRef.current = initialSession;
  const initialId = initialSession?.id;

  const sessionRef = useRef<AssessmentSessionView | null>(session);
  sessionRef.current = session;
  const answersRef = useRef<Record<string, string>>(answers);
  answersRef.current = answers;
  const checkedFeedbackRef = useRef<Record<string, AssessmentFeedback>>(checkedFeedbackById);
  checkedFeedbackRef.current = checkedFeedbackById;
  const flaggedRef = useRef<Set<string>>(flaggedIds);
  flaggedRef.current = flaggedIds;
  const dirtyRef = useRef(false);
  const queueRef = useRef<RevisionQueue<Record<string, string>, AssessmentSessionView> | null>(null);
  const checkController = useRef<AbortController | null>(null);
  const checkInFlightRef = useRef<Promise<AssessmentFeedback | null> | null>(null);

  const persistLocalDraft = useCallback(
    (sessionId: string, nextAnswers: Record<string, string>, nextFlags: Set<string>, dirty: boolean) => {
      return writeAssessmentDraft(baseUrl, learnerId, {
        ...metaRef.current,
        sessionId,
        answers: nextAnswers,
        flaggedIds: [...nextFlags],
        dirty,
        updatedAt: Date.now(),
      }).catch(() => undefined);
    },
    [baseUrl, learnerId],
  );

  useEffect(() => {
    const initialSession = initialRef.current;
    setSession(initialSession);
    sessionRef.current = initialSession;
    setSubmitError(null);
    setCheckingQuestionId(null);
    setCheckError(null);
    setSaveError(null);
    setHydratedId(null);
    dirtyRef.current = false;
    metaRef.current = {};
    setDraftMeta({});
    flaggedRef.current = new Set();
    setFlaggedIds(flaggedRef.current);
    setCheckedFeedbackById(feedbackMapFromSession(initialSession));
    const serverAnswers = initialSession
      ? sanitizeAssessmentAnswers(initialSession.questions, initialSession.answers ?? {})
      : {};
    answersRef.current = serverAnswers;
    setAnswers(serverAnswers);
    setSaveState(onlineManager.isOnline() ? 'idle' : 'offline');
    if (!initialSession) return;

    let cancelled = false;
    void readAssessmentDraft(baseUrl, learnerId, initialSession.id).catch(() => null).then((draft) => {
      if (cancelled) return;
      if (draft) {
        const questionIds = new Set(initialSession.questions.map((question) => question.id));
        flaggedRef.current = new Set(draft.flaggedIds.filter((id) => questionIds.has(id)));
        setFlaggedIds(flaggedRef.current);
        const { currentStepIndex, currentQuestionId, timerState, curriculumContext } = draft;
        metaRef.current = { currentStepIndex, currentQuestionId, timerState, curriculumContext };
        setDraftMeta(metaRef.current);
        if (sessionRef.current?.status === 'OPEN' && draft.dirty && !dirtyRef.current) {
          const localAnswers = sanitizeAssessmentAnswers(initialSession.questions, draft.answers);
          if (!sameAnswers(localAnswers, serverAnswers)) {
            answersRef.current = localAnswers;
            setAnswers(localAnswers);
            dirtyRef.current = true;
            // TOEIC checks the wall clock before restarting autosave on resume.
            if (initialSession.domain !== 'toeic' && onlineManager.isOnline()) {
              setSaveState('saving');
              queueRef.current?.enqueue(localAnswers);
            }
          }
        }
      }
      setHydratedId(initialSession.id);
    });

    if (initialSession.status !== 'OPEN') {
      if (initialSession.status === 'EXPIRED' || initialSession.domain !== 'toeic') {
        void clearAssessmentDraft(baseUrl, learnerId, initialSession.id).catch(() => undefined);
      }
      return () => { cancelled = true; };
    }

    const queue = createRevisionQueue<Record<string, string>, AssessmentSessionView>({
      initialRevision: initialSession.revision,
      debounceMs,
      purgeKey: `assessment-session-${initialSession.id}`,
      transformPayload: (draft) => {
        const current = sessionRef.current;
        if (!current || current.status !== 'OPEN') return null;
        return sanitizeAssessmentAnswers(current.questions, draft);
      },
      send: async (payload, revision, signal) => {
        setSaveState('saving');
        setSaveError(null);
        return saveAssessmentAnswers(client, initialSession.id, { revision, answers: payload }, signal);
      },
      onRevisionAdvanced: (nextRevision, updatedView) => {
        if (cancelled || sessionRef.current?.status !== 'OPEN') return;
        sessionRef.current = updatedView;
        setSession(updatedView);
        queryClient.setQueryData(queryKeys.assessment.session(updatedView.id), updatedView);
        const stillDirty = !sameAnswers(answersRef.current, updatedView.answers ?? {});
        dirtyRef.current = stillDirty;
        setSaveState(stillDirty ? 'saving' : 'saved');
        setSaveError(null);
        persistLocalDraft(updatedView.id, answersRef.current, flaggedRef.current, stillDirty);
        queue.setRevision(nextRevision);
      },
      onStaleRevision: async () => {
        const fresh = await getAssessmentSession(client, initialSession.id);
        if (cancelled || sessionRef.current?.status !== 'OPEN') return undefined;
        sessionRef.current = fresh;
        setSession(fresh);
        queryClient.setQueryData(queryKeys.assessment.session(fresh.id), fresh);
        if (fresh.status !== 'OPEN') {
          dirtyRef.current = false;
          setAnswers(sanitizeAssessmentAnswers(fresh.questions, fresh.answers ?? {}));
          void clearAssessmentDraft(baseUrl, learnerId, fresh.id);
          return undefined;
        }
        return fresh.revision;
      },
      onStateConflict: (error) => {
        if (cancelled || sessionRef.current?.status !== 'OPEN') return;
        if (error.code === 'SESSION_EXPIRED') {
          dirtyRef.current = false;
          setSaveState('error');
          setSaveError(error);
          setSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
          void clearAssessmentDraft(baseUrl, learnerId, initialSession.id);
          return;
        }
        void getAssessmentSession(client, initialSession.id).then((fresh) => {
          if (cancelled || sessionRef.current?.status !== 'OPEN') return;
          sessionRef.current = fresh;
          setSession(fresh);
          queryClient.setQueryData(queryKeys.assessment.session(fresh.id), fresh);
          if (fresh.status !== 'OPEN') {
            dirtyRef.current = false;
            void clearAssessmentDraft(baseUrl, learnerId, fresh.id);
          }
        }).catch(() => undefined);
      },
      onError: (error) => {
        if (cancelled || sessionRef.current?.status !== 'OPEN') return;
        if (error instanceof ApiError) {
          if (error.code === 'SESSION_EXPIRED' || error.status === 410) {
            dirtyRef.current = false;
            setSession((previous) => previous ? { ...previous, status: 'EXPIRED' } : previous);
            void clearAssessmentDraft(baseUrl, learnerId, initialSession.id).catch(() => undefined);
            return;
          }
          if (error.kind === 'aborted') return;
          if (error.kind === 'network' || error.kind === 'timeout') {
            setSaveState('offline');
            setSaveError(error);
            return;
          }
          if (error.kind === 'rateLimited') {
            setSaveState('rateLimited');
            setSaveError(error);
            return;
          }
          setSaveState('error');
          setSaveError(error);
          return;
        }
        setSaveState('error');
      },
    });
    queueRef.current = queue;

    return () => {
      cancelled = true;
      checkController.current?.abort();
      checkController.current = null;
      checkInFlightRef.current = null;
      const latest = sessionRef.current;
      const dirtyBeforeDispose = dirtyRef.current;
      const pendingPayload = dirtyBeforeDispose && latest?.status === 'OPEN'
        ? sanitizeAssessmentAnswers(latest.questions, answersRef.current)
        : null;
      const revisionAtDispose = queue.getRevision();
      queue.dispose();
      if (queueRef.current === queue) queueRef.current = null;
      if (pendingPayload && latest) {
        void saveAssessmentAnswers(client, initialSession.id, {
          revision: revisionAtDispose,
          answers: pendingPayload,
        })
          .then((saved) => {
            if (!dirtyRef.current || answersRef.current === pendingPayload) {
              void persistLocalDraft(saved.id, pendingPayload, flaggedRef.current, false);
            }
            queryClient.setQueryData(queryKeys.assessment.session(saved.id), saved);
            return Promise.all([
              queryClient.invalidateQueries({ queryKey: queryKeys.assessment.sessions(latest.domain) }),
              ...(latest.domain === 'toeic'
                ? [queryClient.invalidateQueries({ queryKey: queryKeys.toeic.all() })]
                : []),
            ]);
          })
          .catch(() => undefined);
      }
    };
  }, [baseUrl, client, debounceMs, initialId, learnerId, persistLocalDraft, queryClient]);

  useEffect(() => {
    const current = sessionRef.current;
    if (!initialSession || current?.id !== initialSession.id || initialSession.revision < current.revision) return;
    sessionRef.current = initialSession;
    setSession(initialSession);
    if (initialSession.status !== 'OPEN') queueRef.current?.cancel();
    else queueRef.current?.setRevision(initialSession.revision);
    if (!dirtyRef.current || initialSession.status !== 'OPEN') {
      answersRef.current = sanitizeAssessmentAnswers(initialSession.questions, initialSession.answers ?? {});
      setAnswers(answersRef.current);
      setCheckedFeedbackById(feedbackMapFromSession(initialSession));
    }
  }, [initialSession]);

  const updateDraftMeta = useCallback((meta: AssessmentDraftMeta) => {
    const current = sessionRef.current;
    if (current?.status !== 'OPEN') return;
    metaRef.current = { ...metaRef.current, ...meta };
    setDraftMeta(metaRef.current);
    return persistLocalDraft(current.id, answersRef.current, flaggedRef.current, dirtyRef.current);
  }, [persistLocalDraft]);

  // Re-sync local dirty answers when connectivity returns.
  useEffect(() => {
    const unsubscribe = onlineManager.subscribe((isOnline) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN' || submittingRef.current) return;
      if (!isOnline) {
        setSaveState('offline');
        return;
      }
      if (dirtyRef.current && queueRef.current) {
        setSaveState('saving');
        queueRef.current.enqueue(answersRef.current);
      } else {
        setSaveState((prev) => (prev === 'offline' ? 'saved' : prev));
      }
    });
    return unsubscribe;
  }, []);

  const selectAnswer = useCallback(
    (questionId: string, optionKey: string) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN' || submittingRef.current) return;
      if (answersRef.current[questionId] === optionKey) return;
      const question = current.questions.find((q) => q.id === questionId);
      if (!question || !question.options.some((opt) => opt.key === optionKey)) return;

      const nextAnswers = sanitizeAssessmentAnswers(current.questions, {
        ...answersRef.current,
        [questionId]: optionKey,
      });
      answersRef.current = nextAnswers;
      dirtyRef.current = true;
      setAnswers(nextAnswers);
      setSubmitError(null);
      persistLocalDraft(current.id, nextAnswers, flaggedRef.current, true);

      if (!onlineManager.isOnline()) {
        setSaveState('offline');
        return;
      }
      setSaveState('saving');
      queueRef.current?.enqueue(nextAnswers);
    },
    [persistLocalDraft],
  );

  const toggleFlag = useCallback(
    (questionId: string) => {
      const current = sessionRef.current;
      if (!current || !current.questions.some((question) => question.id === questionId)) return;
      const next = new Set(flaggedRef.current);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      flaggedRef.current = next;
      setFlaggedIds(next);
      if (current.status === 'OPEN') void persistLocalDraft(current.id, answersRef.current, next, dirtyRef.current);
    },
    [persistLocalDraft],
  );

  const flushBeforeExit = useCallback(async () => {
    const queue = queueRef.current;
    if (!queue || (!queue.isPending() && !queue.isInFlight())) return;
    try {
      await queue.flush();
    } catch {
      // Best-effort save on exit; local draft remains preserved in AsyncStorage.
    }
  }, []);

  const retrySave = useCallback(() => {
    const current = sessionRef.current;
    if (!current || current.status !== 'OPEN' || !queueRef.current || submittingRef.current || !dirtyRef.current || !onlineManager.isOnline()) return;
    setSaveState('saving');
    setSaveError(null);
    queueRef.current.enqueue(answersRef.current);
  }, []);

  const checkAnswer = useCallback(
    async (questionId: string, optionKey: string): Promise<AssessmentFeedback | null> => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN' || current.mode !== 'STUDY') return null;
      if (checkedFeedbackRef.current[questionId]) {
        return checkedFeedbackRef.current[questionId];
      }
      if (checkInFlightRef.current || submittingRef.current) return null;

      const question = current.questions.find((q) => q.id === questionId);
      if (!question || !question.options.some((opt) => opt.key === optionKey)) return null;

      const controller = new AbortController();
      checkController.current = controller;
      const { signal } = controller;
      setCheckingQuestionId(questionId);
      setCheckError(null);

      const run = (async (): Promise<AssessmentFeedback | null> => {
        try {
          const revision = queueRef.current?.getRevision() ?? current.revision;
          let response;
          try {
            response = await checkAssessmentQuestion(client, current.id, questionId, {
              revision,
              answer: optionKey,
            }, signal);
          } catch (err) {
            if (signal.aborted) return null;
            if (err instanceof ApiError && err.status === 409 && err.code === 'STALE_REVISION') {
              const fresh = await getAssessmentSession(client, current.id, signal);
              if (signal.aborted) return null;
              const freshAnswers = sanitizeAssessmentAnswers(fresh.questions, fresh.answers ?? {});
              const freshChecked = feedbackMapFromSession(fresh);
              sessionRef.current = fresh;
              answersRef.current = freshAnswers;
              checkedFeedbackRef.current = freshChecked;
              setSession(fresh);
              setAnswers(freshAnswers);
              setCheckedFeedbackById(freshChecked);
              queryClient.setQueryData(queryKeys.assessment.session(fresh.id), fresh);
              queueRef.current?.setRevision(fresh.revision);
              if (fresh.status !== 'OPEN') {
                void clearAssessmentDraft(baseUrl, learnerId, fresh.id);
                return null;
              }
              if (freshChecked[questionId]) {
                return freshChecked[questionId];
              }
              response = await checkAssessmentQuestion(client, current.id, questionId, {
                revision: fresh.revision,
                answer: optionKey,
              }, signal);
            } else {
              throw err;
            }
          }

          const latestSession = sessionRef.current;
          if (signal.aborted || latestSession?.status !== 'OPEN' || latestSession.revision > response.revision) return null;
          const nextAnswers = sanitizeAssessmentAnswers(latestSession.questions, {
            ...answersRef.current,
            [questionId]: optionKey,
          });
          const nextChecked = {
            ...checkedFeedbackRef.current,
            [questionId]: response.feedback,
          };
          answersRef.current = nextAnswers;
          checkedFeedbackRef.current = nextChecked;
          dirtyRef.current = false;
          setAnswers(nextAnswers);
          setCheckedFeedbackById(nextChecked);
          setSaveState('saved');
          setSaveError(null);
          queueRef.current?.setRevision(response.revision);
          const nextSession: AssessmentSessionView = {
            ...latestSession,
            revision: response.revision,
            answers: nextAnswers,
            checkedFeedback: Object.values(nextChecked),
          };
          sessionRef.current = nextSession;
          setSession(nextSession);
          queryClient.setQueryData(queryKeys.assessment.session(nextSession.id), nextSession);
          persistLocalDraft(current.id, nextAnswers, flaggedRef.current, false);
          return response.feedback;
        } catch (error) {
          if (signal.aborted) return null;
          if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') {
            setSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
            await clearAssessmentDraft(baseUrl, learnerId, current.id);
          }
          if (!signal.aborted) setCheckError(error);
          return null;
        } finally {
          if (checkController.current === controller) {
            checkController.current = null;
            checkInFlightRef.current = null;
            setCheckingQuestionId(null);
          }
        }
      })();

      checkInFlightRef.current = run;
      return run;
    },
    [baseUrl, client, learnerId, persistLocalDraft, queryClient],
  );

  const submit = useCallback(async (options?: { atomicOnly?: boolean }): Promise<AssessmentSessionView | null> => {
    const current = sessionRef.current;
    if (!current || submittingRef.current) return null;
    if (current.status !== 'OPEN') return current;
    submittingRef.current = true;
    const atomic = current.domain === 'toeic';

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (checkInFlightRef.current) {
        await checkInFlightRef.current;
      }
      const latestSession = sessionRef.current ?? current;
      if (latestSession.status !== 'OPEN') return latestSession;

      let revision = queueRef.current?.getRevision() ?? latestSession.revision;
      if (atomic && options?.atomicOnly) {
        // A save already committed by Core is reconciled through STALE_REVISION below.
        queueRef.current?.cancel();
      } else if (queueRef.current && (queueRef.current.isPending() || queueRef.current.isInFlight())) {
        const flushed = await queueRef.current.flush();
        revision = flushed.revision;
      } else if (dirtyRef.current && queueRef.current) {
        queueRef.current.enqueue(answersRef.current);
        const flushed = await queueRef.current.flush();
        revision = flushed.revision;
      }

      let submitted: AssessmentSessionView;
      try {
        submitted = await submitAssessmentSession(client, current.id, {
          revision,
          ...(atomic ? { answers: sanitizeAssessmentAnswers(latestSession.questions, answersRef.current) } : {}),
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.code === 'STALE_REVISION') {
          const fresh = await getAssessmentSession(client, current.id);
          if (fresh.status === 'SUBMITTED') {
            submitted = fresh;
          } else if (fresh.status === 'EXPIRED') {
            setSession(fresh);
            queryClient.setQueryData(queryKeys.assessment.session(fresh.id), fresh);
            void clearAssessmentDraft(baseUrl, learnerId, fresh.id);
            return fresh;
          } else if (atomic) {
            queueRef.current?.setRevision(fresh.revision);
            submitted = await submitAssessmentSession(client, current.id, {
              revision: fresh.revision,
              answers: sanitizeAssessmentAnswers(fresh.questions, dirtyRef.current ? answersRef.current : fresh.answers),
            });
          } else {
            const saved = await saveAssessmentAnswers(client, current.id, {
              revision: fresh.revision,
              answers: sanitizeAssessmentAnswers(fresh.questions, answersRef.current),
            });
            submitted = await submitAssessmentSession(client, current.id, {
              revision: saved.revision,
            });
          }
        } else {
          throw err;
        }
      }

      dirtyRef.current = false;
      setSaveState('saved');
      sessionRef.current = submitted;
      setSession(submitted);
      queryClient.setQueryData(queryKeys.assessment.session(submitted.id), submitted);
      if (atomic && (flaggedRef.current.size > 0 || metaRef.current.curriculumContext)) {
        await persistLocalDraft(submitted.id, {}, flaggedRef.current, false);
      } else {
        await clearAssessmentDraft(baseUrl, learnerId, submitted.id).catch(() => undefined);
      }
      await invalidateAfterAssessmentSubmit(queryClient, submitted.domain);
      return submitted;
    } catch (error) {
      if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') {
        setSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
        await clearAssessmentDraft(baseUrl, learnerId, current.id);
      }
      setSubmitError(error);
      return null;
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [baseUrl, client, learnerId, persistLocalDraft, queryClient]);

  return {
    session,
    answers,
    checkedFeedbackById,
    checkingQuestionId,
    checkError,
    flaggedIds,
    draftMeta,
    draftReady: session != null && hydratedId === session.id,
    updateDraftMeta,
    saveState,
    saveError,
    isSubmitting,
    submitError,
    selectAnswer,
    checkAnswer,
    toggleFlag,
    retrySave,
    flushBeforeExit,
    submit,
  };
}
