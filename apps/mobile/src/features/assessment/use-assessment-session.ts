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
  const activeSessionIdRef = useRef<string | null>(null);
  const checkInFlightRef = useRef<Promise<AssessmentFeedback | null> | null>(null);

  const persistLocalDraft = useCallback(
    (sessionId: string, nextAnswers: Record<string, string>, nextFlags: Set<string>, dirty: boolean) => {
      void writeAssessmentDraft(baseUrl, learnerId, {
        sessionId,
        answers: nextAnswers,
        flaggedIds: [...nextFlags],
        dirty,
        updatedAt: Date.now(),
      });
    },
    [baseUrl, learnerId],
  );

  // Sync incoming session updates when initialSession changes identity or status.
  useEffect(() => {
    if (!initialSession) {
      queueRef.current?.dispose();
      queueRef.current = null;
      activeSessionIdRef.current = null;
      setSession(null);
      setAnswers({});
      setCheckedFeedbackById({});
      setCheckingQuestionId(null);
      setCheckError(null);
      setFlaggedIds(new Set());
      dirtyRef.current = false;
      setSaveState(onlineManager.isOnline() ? 'idle' : 'offline');
      setSaveError(null);
      return;
    }

    const isSameSession = activeSessionIdRef.current === initialSession.id;
    activeSessionIdRef.current = initialSession.id;
    setSession(initialSession);
    setSubmitError(null);

    if (initialSession.status !== 'OPEN') {
      queueRef.current?.dispose();
      queueRef.current = null;
      dirtyRef.current = false;
      setAnswers(sanitizeAssessmentAnswers(initialSession.questions, initialSession.answers ?? {}));
      setCheckedFeedbackById(feedbackMapFromSession(initialSession));
      setCheckingQuestionId(null);
      setCheckError(null);
      setSaveState('idle');
      void clearAssessmentDraft(baseUrl, learnerId, initialSession.id);
      return;
    }

    if (!isSameSession) {
      const serverAnswers = sanitizeAssessmentAnswers(initialSession.questions, initialSession.answers ?? {});
      setAnswers(serverAnswers);
      setCheckedFeedbackById(feedbackMapFromSession(initialSession));
      setCheckingQuestionId(null);
      setCheckError(null);
      setFlaggedIds(new Set());
      dirtyRef.current = false;
      setSaveState(onlineManager.isOnline() ? 'idle' : 'offline');
      setSaveError(null);

      let cancelled = false;
      void readAssessmentDraft(baseUrl, learnerId, initialSession.id).then((draft) => {
        if (cancelled || !draft) return;
        const cleanFlags = new Set(
          draft.flaggedIds.filter((id) => initialSession.questions.some((q) => q.id === id)),
        );
        if (cleanFlags.size > 0) {
          setFlaggedIds(cleanFlags);
        }
        const mergedDraft = sanitizeAssessmentAnswers(initialSession.questions, draft.answers);
        if (draft.dirty && !sameAnswers(mergedDraft, serverAnswers)) {
          setAnswers(mergedDraft);
          dirtyRef.current = true;
          if (onlineManager.isOnline()) {
            setSaveState('saving');
            queueRef.current?.enqueue(mergedDraft);
          } else {
            setSaveState('offline');
          }
        }
      });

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
          if (error.code === 'SESSION_EXPIRED') {
            dirtyRef.current = false;
            setSaveState('error');
            setSaveError(error);
            setSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
            void clearAssessmentDraft(baseUrl, learnerId, initialSession.id);
            return;
          }
          void getAssessmentSession(client, initialSession.id).then((fresh) => {
            setSession(fresh);
            queryClient.setQueryData(queryKeys.assessment.session(fresh.id), fresh);
            if (fresh.status !== 'OPEN') {
              dirtyRef.current = false;
              void clearAssessmentDraft(baseUrl, learnerId, fresh.id);
            }
          }).catch(() => undefined);
        },
        onError: (error) => {
          if (error instanceof ApiError) {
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
        queue.dispose();
        if (queueRef.current === queue) {
          queueRef.current = null;
        }
      };
    }

    queueRef.current?.setRevision(initialSession.revision);
  }, [baseUrl, client, debounceMs, initialSession, learnerId, persistLocalDraft, queryClient]);

  // Re-sync local dirty answers when connectivity returns.
  useEffect(() => {
    const unsubscribe = onlineManager.subscribe((isOnline) => {
      const current = sessionRef.current;
      if (!current || current.status !== 'OPEN') return;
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
      if (!current || current.status !== 'OPEN') return;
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
      if (!current) return;
      setFlaggedIds((prev) => {
        const next = new Set(prev);
        if (next.has(questionId)) {
          next.delete(questionId);
        } else {
          next.add(questionId);
        }
        flaggedRef.current = next;
        if (current.status === 'OPEN') {
          persistLocalDraft(current.id, answersRef.current, next, dirtyRef.current);
        }
        return next;
      });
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
    if (!current || current.status !== 'OPEN' || !queueRef.current) return;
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
      if (checkInFlightRef.current) return null;

      const question = current.questions.find((q) => q.id === questionId);
      if (!question || !question.options.some((opt) => opt.key === optionKey)) return null;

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
            });
          } catch (err) {
            if (err instanceof ApiError && err.status === 409 && err.code === 'STALE_REVISION') {
              const fresh = await getAssessmentSession(client, current.id);
              const freshAnswers = sanitizeAssessmentAnswers(fresh.questions, fresh.answers ?? {});
              const freshChecked = feedbackMapFromSession(fresh);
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
              });
            } else {
              throw err;
            }
          }

          const nextAnswers = sanitizeAssessmentAnswers(current.questions, {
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
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  revision: response.revision,
                  answers: nextAnswers,
                  checkedFeedback: Object.values(nextChecked),
                }
              : prev,
          );
          persistLocalDraft(current.id, nextAnswers, flaggedRef.current, false);
          return response.feedback;
        } catch (error) {
          if (error instanceof ApiError && error.code === 'SESSION_EXPIRED') {
            setSession((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
            await clearAssessmentDraft(baseUrl, learnerId, current.id);
          }
          setCheckError(error);
          return null;
        } finally {
          checkInFlightRef.current = null;
          setCheckingQuestionId(null);
        }
      })();

      checkInFlightRef.current = run;
      return run;
    },
    [baseUrl, client, learnerId, persistLocalDraft, queryClient],
  );

  const submit = useCallback(async (): Promise<AssessmentSessionView | null> => {
    const current = sessionRef.current;
    if (!current) return null;
    if (current.status === 'SUBMITTED') return current;

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      if (checkInFlightRef.current) {
        await checkInFlightRef.current;
      }
      const latestSession = sessionRef.current ?? current;
      if (latestSession.status === 'SUBMITTED') return latestSession;

      let revision = queueRef.current?.getRevision() ?? latestSession.revision;
      if (queueRef.current && (queueRef.current.isPending() || queueRef.current.isInFlight())) {
        const flushed = await queueRef.current.flush();
        revision = flushed.revision;
      } else if (dirtyRef.current && queueRef.current) {
        queueRef.current.enqueue(answersRef.current);
        const flushed = await queueRef.current.flush();
        revision = flushed.revision;
      }

      let submitted: AssessmentSessionView;
      try {
        submitted = await submitAssessmentSession(client, current.id, { revision });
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
      setSession(submitted);
      queryClient.setQueryData(queryKeys.assessment.session(submitted.id), submitted);
      await clearAssessmentDraft(baseUrl, learnerId, submitted.id);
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
      setIsSubmitting(false);
    }
  }, [baseUrl, client, learnerId, queryClient]);

  return {
    session,
    answers,
    checkedFeedbackById,
    checkingQuestionId,
    checkError,
    flaggedIds,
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
