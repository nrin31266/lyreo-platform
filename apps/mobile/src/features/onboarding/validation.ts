import { ApiError } from '@/api/errors';

export const ONBOARDING_GOALS = ['CONVERSATION', 'WORK', 'TOEIC', 'UNDECIDED'] as const;
export type OnboardingGoal = (typeof ONBOARDING_GOALS)[number];

export const ONBOARDING_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'UNKNOWN'] as const;
export type OnboardingLevel = (typeof ONBOARDING_LEVELS)[number];

export const TOEIC_SCORE_PRESETS = [450, 600, 750, 900] as const;
export const DAILY_MINUTES_PRESETS = [5, 10, 15, 30, 60] as const;

export const MIN_DAILY_MINUTES = 5;
export const MAX_DAILY_MINUTES = 240;
export const DEFAULT_DAILY_MINUTES = 15;

export const MIN_TOEIC_SCORE = 10;
export const MAX_TOEIC_SCORE = 990;
export const TOEIC_SCORE_STEP = 5;
export const DEFAULT_TOEIC_SCORE = 600;

export type OnboardingDraft = {
  goal: OnboardingGoal;
  currentLevel: OnboardingLevel;
  dailyMinutes: number;
  toeicTargetScore: number | null;
};

export type OnboardingPayload = {
  goal: OnboardingGoal;
  currentLevel: OnboardingLevel;
  dailyMinutes: number;
  toeicTargetScore: number | null;
};

export type OnboardingFieldName = keyof OnboardingPayload;
export type OnboardingFieldErrors = Partial<Record<OnboardingFieldName, string>>;

// Validate the text the learner actually sees. Stripping punctuation turns "1.5" into 15.
export function parseOnboardingNumber(text: string): number | null {
  const value = text.trim();
  return /^\d{1,3}$/.test(value) ? Number(value) : null;
}

export function isValidDailyMinutes(minutes: number | null): minutes is number {
  return minutes !== null && Number.isInteger(minutes) && minutes >= MIN_DAILY_MINUTES && minutes <= MAX_DAILY_MINUTES;
}

export function normalizeDailyMinutes(minutes: number): number {
  if (!Number.isFinite(minutes)) return DEFAULT_DAILY_MINUTES;
  return Math.round(Math.min(MAX_DAILY_MINUTES, Math.max(MIN_DAILY_MINUTES, minutes)));
}

export function isValidToeicTargetScore(score: number | null | undefined): score is number {
  return (
    typeof score === 'number'
    && Number.isInteger(score)
    && score >= MIN_TOEIC_SCORE
    && score <= MAX_TOEIC_SCORE
    && score % TOEIC_SCORE_STEP === 0
  );
}

export function stepToeicTargetScore(currentScore: number | null, delta: -5 | 5): number {
  const round = delta > 0 ? Math.floor : Math.ceil;
  const base = currentScore !== null && Number.isFinite(currentScore)
    ? round(currentScore / TOEIC_SCORE_STEP) * TOEIC_SCORE_STEP
    : DEFAULT_TOEIC_SCORE;
  return Math.min(MAX_TOEIC_SCORE, Math.max(MIN_TOEIC_SCORE, base + delta));
}

export function buildOnboardingPayload(draft: OnboardingDraft): OnboardingPayload {
  return {
    goal: draft.goal,
    currentLevel: draft.currentLevel,
    dailyMinutes: normalizeDailyMinutes(draft.dailyMinutes),
    toeicTargetScore: draft.goal === 'TOEIC' ? draft.toeicTargetScore : null,
  };
}

export function mapOnboardingFieldErrors(error: unknown): OnboardingFieldErrors {
  if (!(error instanceof ApiError) || error.kind !== 'validation' || !error.fieldErrors) {
    return {};
  }
  const mapped: OnboardingFieldErrors = {};
  for (const violation of error.fieldErrors) {
    if (
      violation.field === 'goal'
      || violation.field === 'currentLevel'
      || violation.field === 'dailyMinutes'
      || violation.field === 'toeicTargetScore'
    ) {
      mapped[violation.field] = violation.message;
    }
  }
  return mapped;
}
