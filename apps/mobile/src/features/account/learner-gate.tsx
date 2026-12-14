import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useApiClient } from '@/api/api-provider';
import { sessionEvents } from '@/auth/session-events';
import { useSession } from '@/auth/use-session';
import {
  getLearnerProfile,
  type LearnerProfileDto,
  type LearnerProfileResponse,
} from '@/features/onboarding/api';
import { getCurrentUser, hasLearnerRole, type CurrentUser } from './api';

export type LearnerGateState =
  | { status: 'loading'; onboarded: false }
  | { status: 'error'; onboarded: false }
  | {
      status: 'ready';
      me: CurrentUser;
      profile: LearnerProfileResponse;
      onboarded: boolean;
    };

type LearnerGateContextValue = LearnerGateState & {
  reload: () => void;
  markOnboarded: (profile: LearnerProfileDto) => void;
};

const LearnerGateContext = createContext<LearnerGateContextValue | null>(null);

export function LearnerGateProvider({ children }: PropsWithChildren) {
  const client = useApiClient();
  const { status: sessionStatus, invalidateSession } = useSession();
  const [state, setState] = useState<LearnerGateState>({ status: 'loading', onboarded: false });
  const controllerRef = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    if (sessionStatus !== 'authenticated') return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'loading', onboarded: false });

    void (async () => {
      try {
        const me = await getCurrentUser(client, controller.signal);
        if (controller.signal.aborted) return;

        if (!hasLearnerRole(me)) {
          await invalidateSession();
          sessionEvents.emitSessionEnded('forbidden_role');
          return;
        }

        const profile = await getLearnerProfile(client, controller.signal);
        if (controller.signal.aborted) return;

        if (profile.userId !== me.id || (profile.profile && profile.profile.learnerId !== me.id)) {
          setState({ status: 'error', onboarded: false });
          return;
        }
        setState({
          status: 'ready',
          me,
          profile,
          onboarded: Boolean(profile.onboarded),
        });
      } catch {
        if (controller.signal.aborted) return;
        setState({ status: 'error', onboarded: false });
      }
    })();
  }, [client, invalidateSession, sessionStatus]);

  useEffect(() => {
    load();
    return () => controllerRef.current?.abort();
  }, [load]);

  const markOnboarded = useCallback((savedProfile: LearnerProfileDto) => {
    setState((current) => {
      // A delayed PATCH or avatar upload must not overwrite a newer learner's profile.
      if (current.status !== 'ready' || current.me.id !== savedProfile.learnerId) return current;
      return {
        ...current,
        onboarded: true,
        profile: {
          ...current.profile,
          onboarded: true,
          profile: savedProfile,
        },
      };
    });
  }, []);

  const value = useMemo<LearnerGateContextValue>(() => ({
    ...state,
    reload: load,
    markOnboarded,
  }), [load, markOnboarded, state]);

  return <LearnerGateContext.Provider value={value}>{children}</LearnerGateContext.Provider>;
}

export function useOptionalLearnerGate(): LearnerGateContextValue | null {
  return useContext(LearnerGateContext);
}
