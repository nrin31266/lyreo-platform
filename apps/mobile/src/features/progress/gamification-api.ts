import type { ApiClient } from '@/api/client';
import type { GamificationSummary } from './progress-summary';

// A short hand-off from Home, not a delay for invalidated study results.
export const REWARD_FRESH_MS = 15_000;

export type RewardSummary = GamificationSummary & {
  xp: number;
  xpIntoCurrentLevel: number;
  xpToNextLevel: number;
  maxLevel: number;
  maxLevelReached: boolean;
  nextMilestoneLevel: number;
  nextMilestoneDiamonds: number;
  longestStreak: number;
  studiedToday: boolean;
  baseXp?: number;
  xpGrowthPerLevel?: number;
  xpLevelMultiplier?: number;
  milestoneInterval?: number;
  milestoneDiamondBase?: number;
  milestoneDiamondGrowth?: number;
};

export const missionPeriods = ['DAILY', 'WEEKLY', 'ONE_TIME'] as const;
export type Mission = {
  missionId: string;
  title: string;
  metric: string;
  recurrence: typeof missionPeriods[number];
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  xpReward: number;
  diamondReward: number;
  periodKey: string;
  periodEndsAt: string | null;
};

/** Core uses an exclusive UTC boundary for recurring missions, and no end for one-time missions. */
export function isMissionCurrent(mission: Pick<Mission, 'periodEndsAt' | 'recurrence'>, now = Date.now()) {
  return mission.periodEndsAt == null
    ? mission.recurrence === 'ONE_TIME'
    : Date.parse(mission.periodEndsAt) > now;
}

export function isMissionClaimable(mission: Mission, now = Date.now()) {
  return mission.completed && !mission.claimed && isMissionCurrent(mission, now);
}

export type Achievement = {
  achievementId: string;
  title: string;
  description: string | null;
  metric: string;
  target: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
  xpReward: number;
  diamondReward: number;
  badgeAssetId: string | null;
  badgeUrl: string | null;
};

export type LedgerPage = {
  balance: number;
  page: number;
  hasMore: boolean;
  items: { id: string; type: string; amount: number; createdAt: string }[];
};

const base = '/api/v1/gamification';

export function getRewardSummary(client: ApiClient, signal?: AbortSignal) {
  return client.request<RewardSummary>(`${base}/summary`, { signal });
}

export function getMissions(client: ApiClient, signal?: AbortSignal) {
  return client.request<Mission[]>(`${base}/missions`, { signal });
}

export function getAchievements(client: ApiClient, signal?: AbortSignal) {
  return client.request<Achievement[]>(`${base}/achievements`, { signal });
}

export function getLedger(client: ApiClient, page: number, signal?: AbortSignal) {
  return client.request<LedgerPage>(`${base}/ledger?page=${page}&size=20`, { signal });
}

export function postMissionClaim(client: ApiClient, mission: Pick<Mission, 'missionId' | 'periodKey'>) {
  return client.request<Pick<Mission, 'missionId' | 'periodKey'>>(`${base}/missions/${encodeURIComponent(mission.missionId)}/claim`, {
    method: 'POST', idempotencyKey: `mission:${mission.missionId}:${mission.periodKey}`,
  });
}

type BadgeImage = { uri: string; etag?: string };

export async function getAchievementBadge(
  client: ApiClient, achievementId: string, cached: BadgeImage | undefined, signal?: AbortSignal,
): Promise<BadgeImage> {
  if (!client.requestRaw) throw new Error('Binary requests are unavailable');
  const response = await client.requestRaw(`${base}/achievements/${encodeURIComponent(achievementId)}/badge`, {
    signal,
    headers: cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
  });
  if (response.notModified && cached) return cached;

  const mime = response.headers.get('Content-Type');
  if (!response.data || !mime?.startsWith('image/')) throw new Error('Invalid badge image');
  const bytes = new Uint8Array(response.data);
  const blocks = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    blocks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return { uri: `data:${mime};base64,${btoa(blocks.join(''))}`, etag: response.etag };
}
