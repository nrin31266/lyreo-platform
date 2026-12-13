import { createContext, useContext } from 'react';
import type { AskAiContext } from './tutor-api';

type TutorLauncher = {
  open: (context: AskAiContext) => void;
  headerTools?: { onAsk: () => void; onLookup: () => void };
};

export const TutorLauncherContext = createContext<TutorLauncher | undefined>(undefined);

export function useTutorLauncher() {
  return useContext(TutorLauncherContext)?.open;
}

export function useHeaderStudyTools() {
  return useContext(TutorLauncherContext)?.headerTools;
}
