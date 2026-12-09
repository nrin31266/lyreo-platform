import type { PracticeMode } from './study-types';
import type { PracticeFeedback, PracticeReveal } from './practice-types';

export type PracticeSaveState =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'offline'
  | 'rateLimited'
  | 'error';

export type StandardPracticeQuestion = {
  id: string;
  entryId: string;
  unitId: string | null;
  mode: Exclude<PracticeMode, 'MIXED'>;
  prompt: string;
  secondaryPrompt: string | null;
  pos: string | null;
  ipaUk: string | null;
  ipaUs: string | null;
  audioId: string | null;
  ukAudioId: string | null;
  usAudioId: string | null;
  imageId: string | null;
  audioUrl?: string | null;
  ukAudioUrl?: string | null;
  usAudioUrl?: string | null;
  imageUrl?: string | null;
  options: { key: string; text: string }[] | null;
  scrambledLetters: string[] | null;
  wordLengths: number[] | null;
  maskedTerm: string | null;
  blankPositions: number[] | null;
  clozeSentence: string | null;
  spanStart: number | null;
  spanEnd: number | null;
  exampleVi: string | null;
  checked: boolean | null;
  gaveUp: boolean | null;
};

export type StandardPracticeResult = {
  correctCount: number;
  totalCount: number;
  accuracyPercent: number;
  questions: PracticeFeedback[];
};

export type StandardPracticeSession = {
  id: string;
  packId: string;
  unitId: string | null;
  unitTitle: string | null;
  mode: PracticeMode;
  status: 'OPEN' | 'SUBMITTED' | 'EXPIRED';
  revision: number;
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
  questions: StandardPracticeQuestion[];
  answers: Record<string, string>;
  result: StandardPracticeResult | null;
  checkedFeedback: PracticeFeedback[];
  interactionVersion?: number;
};

export type PracticeCheckResult = PracticeReveal & {
  revision: number;
  questionId: string;
  entryId: string;
  prompt: string;
  baseTerm?: string;
  learnerAnswer: string | null;
  correctAnswer?: string;
  correct: boolean;
  hintsUsed: number;
  gaveUp: boolean;
  unitId: string | null;
};

export type PracticeSessionSummary = {
  id: string;
  packId: string;
  unitId: string | null;
  unitTitle: string | null;
  mode: PracticeMode;
  status: 'OPEN' | 'SUBMITTED' | 'EXPIRED';
  revision: number;
  questionCount: number;
  correctCount: number | null;
  totalCount: number | null;
  createdAt: string;
  expiresAt: string;
  submittedAt: string | null;
};

export type PracticeSessionPage = {
  items: PracticeSessionSummary[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};
