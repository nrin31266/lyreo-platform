import { ApiClient, HttpError } from '@/api/client';

export type Me = {
  id: string;
  subject: string;
  email: string;
  displayName?: string;
  roles: string[];
};

export type Profile = {
  learnerId: string;
  displayName: string | null;
  currentLevel: string;
  goal: string;
  dailyMinutes: number;
  toeicTargetScore: number | null;
};
export type Account = { me: Me; api: ApiClient };
export type Learner = Account & { profile: Profile };

export async function identify(api: ApiClient, subject: string): Promise<Account> {
  const me = await api.request<Me>('/api/v1/me');
  if (!subject || !me?.id || me.subject !== subject || !Array.isArray(me.roles) || !me.roles.includes('LEARNER')) {
    throw new HttpError(403);
  }
  return { api, me };
}

export async function readProfile({ me, api }: Account) {
  const result = await api.request<{ userId: string; onboarded: boolean; profile: Profile | null }>(
    '/api/v1/learner/profile',
  );
  if (me.id !== result.userId || (result.onboarded === true
    ? result.profile?.learnerId !== me.id
    : result.onboarded !== false || result.profile !== null)) throw new HttpError(403);
  return result.profile;
}
