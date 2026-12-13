import { createContext, useContext } from 'react';
import type { AskAiContext } from './tutor-api';

export const TutorLauncherContext = createContext<((context: AskAiContext) => void) | undefined>(undefined);

export function useTutorLauncher() {
  return useContext(TutorLauncherContext);
}
