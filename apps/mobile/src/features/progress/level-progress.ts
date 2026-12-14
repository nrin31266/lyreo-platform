import type { RewardSummary } from './gamification-api';

type LevelSnapshot = Partial<RewardSummary> & { xpPerLevel?: number };

export type LevelProgress =
  | { kind: 'max'; level: number; percent: 100 }
  | { kind: 'next'; level: number; nextLevel: number; earned: number; required: number; remaining: number; percent: number };

const count = (value: number | undefined): value is number =>
  value !== undefined && Number.isSafeInteger(value) && value >= 0;

/**
 * Core's LevelProgression already applies the configured curve. xp is lifetime XP,
 * xpToNextLevel is the remainder, and the milestone may be several levels away.
 * Never infer a full/empty bar from a partial or inconsistent summary.
 */
export function levelProgress(summary?: LevelSnapshot | null): LevelProgress | null {
  if (!summary) return null;
  const { level, maxLevel, maxLevelReached, xpIntoCurrentLevel: earned, xpToNextLevel: remaining } = summary;
  if (!count(level) || level < 1 || !count(maxLevel) || level > maxLevel
    || maxLevelReached !== (level === maxLevel) || !count(earned) || !count(remaining)) return null;

  const required = earned + remaining;
  if (!Number.isSafeInteger(required)) return null;
  if (summary.xpPerLevel !== undefined && summary.xpPerLevel !== required) return null;
  if (maxLevelReached) return required === 0 ? { kind: 'max', level, percent: 100 } : null;
  if (!remaining || (summary.xp !== undefined && (!count(summary.xp) || summary.xp < earned))) return null;

  // The shared progress bar rounds its accessibility value. Reserve 100 for the cap.
  const percent = Math.min(99, Math.round(100 * earned / required));
  return { kind: 'next', level, nextLevel: level + 1, earned, required, remaining, percent };
}

export type LevelRoadmapEntry = {
  level: number;
  totalXp: number;
  stepXp: number;
  milestoneDiamonds: number;
  status: 'reached' | 'current' | 'upcoming';
};

const HARD_MAX_LEVEL = 99;
const DEFAULT_BASE_XP = 100;
const DEFAULT_XP_GROWTH = 15;
const DEFAULT_XP_MULTIPLIER = 1.02;
const MAX_XP_MULTIPLIER = 1.25;
const MAX_STEP_XP = 1_000_000_000;
const DEFAULT_MILESTONE_INTERVAL = 5;
const DEFAULT_MILESTONE_DIAMOND_BASE = 15;
const DEFAULT_MILESTONE_DIAMOND_GROWTH = 10;

function positiveInt(value: number | undefined, fallback: number, min = 0) {
  return value !== undefined && Number.isSafeInteger(value) && value >= min ? value : fallback;
}

export function xpRequiredForLevelStep(
  level: number,
  baseXp: number,
  xpGrowthPerLevel: number,
  multiplier: number,
): number {
  const safeLevel = Math.max(1, level);
  const safeBase = Math.max(1, baseXp);
  const safeGrowth = Math.max(0, xpGrowthPerLevel);
  const safeMult = !Number.isFinite(multiplier) || multiplier < 1.0
    ? 1.0
    : Math.min(MAX_XP_MULTIPLIER, multiplier);
  const linear = safeBase + (safeLevel - 1) * safeGrowth;
  const scaled = linear * Math.pow(safeMult, safeLevel - 1);
  if (!Number.isFinite(scaled) || scaled > MAX_STEP_XP) {
    return MAX_STEP_XP;
  }
  return Math.max(1, Math.round(scaled));
}

export function milestoneDiamondsForLevel(
  level: number,
  milestoneInterval: number,
  milestoneDiamondBase: number,
  milestoneDiamondGrowth: number,
  maxLevel: number,
): number {
  if (
    level <= 1
    || milestoneInterval <= 0
    || (milestoneDiamondBase <= 0 && milestoneDiamondGrowth <= 0)
  ) {
    return 0;
  }
  const safeMax = Math.max(1, Math.min(HARD_MAX_LEVEL, maxLevel));
  if (level > safeMax) return 0;
  const isPeriodic = level % milestoneInterval === 0;
  const isCap = level === safeMax;
  if (!isPeriodic && !isCap) return 0;
  const tierIndex = Math.max(0, Math.floor(level / milestoneInterval) - (isPeriodic ? 1 : 0));
  return Math.max(0, milestoneDiamondBase) + tierIndex * Math.max(0, milestoneDiamondGrowth);
}

export function buildLevelRoadmap(summary?: LevelSnapshot | null): LevelRoadmapEntry[] {
  const currentLevel = Math.max(1, positiveInt(summary?.level, 1, 1));
  const maxLevel = Math.max(1, Math.min(HARD_MAX_LEVEL, positiveInt(summary?.maxLevel, HARD_MAX_LEVEL, 1)));
  const inferredBase = currentLevel === 1 && count(summary?.xpPerLevel) && summary.xpPerLevel > 0
    ? summary.xpPerLevel
    : DEFAULT_BASE_XP;
  const baseXp = positiveInt(summary?.baseXp, inferredBase, 1);
  const xpGrowth = positiveInt(summary?.xpGrowthPerLevel, DEFAULT_XP_GROWTH, 0);
  const multiplier = summary?.xpLevelMultiplier !== undefined && Number.isFinite(summary.xpLevelMultiplier)
    ? summary.xpLevelMultiplier
    : DEFAULT_XP_MULTIPLIER;
  const interval = positiveInt(summary?.milestoneInterval, DEFAULT_MILESTONE_INTERVAL, 0);
  const diamondBase = positiveInt(summary?.milestoneDiamondBase, DEFAULT_MILESTONE_DIAMOND_BASE, 0);
  const diamondGrowth = positiveInt(summary?.milestoneDiamondGrowth, DEFAULT_MILESTONE_DIAMOND_GROWTH, 0);

  const entries: LevelRoadmapEntry[] = [];
  let cumulativeXp = 0;
  for (let lvl = 1; lvl <= maxLevel; lvl++) {
    const stepXp = lvl < maxLevel ? xpRequiredForLevelStep(lvl, baseXp, xpGrowth, multiplier) : 0;
    const milestoneDiamonds = milestoneDiamondsForLevel(lvl, interval, diamondBase, diamondGrowth, maxLevel);
    const status: LevelRoadmapEntry['status'] = lvl < currentLevel
      ? 'reached'
      : lvl === currentLevel
        ? 'current'
        : 'upcoming';
    entries.push({
      level: lvl,
      totalXp: cumulativeXp,
      stepXp,
      milestoneDiamonds,
      status,
    });
    cumulativeXp += stepXp;
  }
  return entries;
}
