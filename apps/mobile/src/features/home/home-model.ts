import { isMissionCurrent, type Mission } from '@/features/progress/gamification-api';
import type { StudyEntry, StudyUnit } from '@/features/vocabulary/study-types';

export const DAY_MS = 86_400_000;

export function nextMission(items: readonly Mission[], now: number) {
  return items.filter(item => !item.claimed && item.target > 0 && isMissionCurrent(item, now))
    .sort((a, b) => Number(b.completed) - Number(a.completed)
      || Number(b.recurrence === 'DAILY') - Number(a.recurrence === 'DAILY')
      || b.progress / b.target - a.progress / a.target)[0] ?? null;
}

// Rotate through the eligible units, then advance one entry on each cycle.
// SRS progress does not alter the selection or write a review.
export function dailyUnit(units: readonly StudyUnit[], day: number) {
  const eligible = units.filter(unit => unit.entryCount > 0);
  return eligible.length ? { unit: eligible[day % eligible.length]!, round: Math.floor(day / eligible.length) } : null;
}

export function dailyEntry(entries: readonly StudyEntry[], round: number) {
  const eligible = entries.filter(entry => entry.term.trim() && entry.content.needsReview !== true &&
    entry.content.senses.some(sense => sense.meaningVi?.trim() || sense.definitionEn?.trim()));
  return eligible.length ? eligible[round % eligible.length] ?? null : null;
}
