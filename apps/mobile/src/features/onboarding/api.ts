import type { ApiClient } from '@/api/client';
import type { OnboardingGoal, OnboardingLevel, OnboardingPayload } from './validation';

export type StarterSuggestionDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export type StarterSuggestion = {
  topic: OnboardingGoal;
  difficulty: StarterSuggestionDifficulty;
  dailyMinutes: number;
};

export type LearnerProfileDto = {
  learnerId: string;
  displayName: string | null;
  currentLevel: OnboardingLevel | string;
  goal: OnboardingGoal | string;
  dailyMinutes: number;
  focusArea: string | null;
  toeicTargetScore: number | null;
  preferences?: Record<string, unknown> | null;
  starterSuggestion?: StarterSuggestion | null;
  avatarPreset: string | null;
  avatarUploadId: string | null;
  avatarUrl: string | null;
};

export type LearnerProfileResponse = {
  userId: string;
  onboarded: boolean;
  profile: LearnerProfileDto | null;
};

export function getLearnerProfile(
  client: ApiClient,
  signal?: AbortSignal,
): Promise<LearnerProfileResponse> {
  return client.request<LearnerProfileResponse>('/api/v1/learner/profile', { signal });
}

export function completeOnboarding(
  client: ApiClient,
  payload: OnboardingPayload,
  signal?: AbortSignal,
): Promise<LearnerProfileDto> {
  return client.request<LearnerProfileDto>('/api/v1/learner/onboarding', {
    method: 'PUT',
    signal,
    body: JSON.stringify(payload),
  });
}
