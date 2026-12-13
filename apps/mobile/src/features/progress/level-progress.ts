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
