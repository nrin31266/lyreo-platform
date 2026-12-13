import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useApiClient } from '@/api/api-provider';
import { LearnerGateProvider, useOptionalLearnerGate } from '@/features/account/learner-gate';

jest.mock('@/api/api-provider', () => ({ useApiClient: jest.fn() }));
jest.mock('@/auth/use-session', () => ({ useSession: () => ({ status: 'authenticated' }) }));

const profile = {
  learnerId: 'B', displayName: 'Minh', goal: 'TOEIC', currentLevel: 'B1', dailyMinutes: 20,
  focusArea: 'SPEAKING', toeicTargetScore: 750, avatarPreset: 'BEAR', avatarUploadId: null, avatarUrl: null,
};

async function loadProfile(learnerId: string) {
  const request = jest.fn().mockResolvedValueOnce({ id: 'B', roles: ['LEARNER'] })
    .mockResolvedValueOnce({ userId: 'B', onboarded: true, profile: { ...profile, learnerId } });
  jest.mocked(useApiClient).mockReturnValue({ request });
  return renderHook(() => useOptionalLearnerGate(), { wrapper: LearnerGateProvider });
}

it('never replaces the signed-in learner with an earlier account’s delayed profile response', async () => {
  const { result } = await loadProfile('B');
  await waitFor(() => expect(result.current?.status).toBe('ready'));
  const saved = result.current!.markOnboarded;
  await act(async () => saved({ ...profile, learnerId: 'A', displayName: 'Other learner' }));
  expect(result.current).toMatchObject({ profile: { profile } });
  await act(async () => saved({ ...profile, displayName: 'Updated' }));
  expect(result.current).toMatchObject({ profile: { profile: { displayName: 'Updated' } } });
});

it('rejects a mismatched initial profile before exposing learner details', async () => {
  const { result } = await loadProfile('A');
  await waitFor(() => expect(result.current?.status).toBe('error'));
  expect(result.current).not.toHaveProperty('profile');
});
