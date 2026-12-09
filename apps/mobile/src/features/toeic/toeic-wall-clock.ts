import type { AssessmentTimerRecord } from '@/features/assessment/assessment-draft-store';
import type { AssessmentSessionView } from '@/features/assessment/assessment-types';

export type ToeicWallClockRecord = AssessmentTimerRecord;

export const LISTENING_SECONDS = 45 * 60;
export const READING_SECONDS = 75 * 60;

export function createToeicClock(session: AssessmentSessionView, drillMinutes?: number): ToeicWallClockRecord {
  const full = session.mode === 'FULL_TEST';
  const listening = full ? session.listeningDurationSeconds ?? LISTENING_SECONDS : null;
  const reading = full ? session.readingDurationSeconds ?? READING_SECONDS : null;
  return {
    mode: full ? 'FULL_TEST' : drillMinutes ? 'DRILL_TIMED' : 'DRILL_UNTIMED',
    startedAtEpochMs: Date.parse(session.createdAt),
    totalDurationSeconds: listening !== null && reading !== null ? listening + reading : drillMinutes ? drillMinutes * 60 : null,
    listeningRefSeconds: listening,
    readingRefSeconds: reading,
  };
}

export function computeWallClockSnapshot(state: ToeicWallClockRecord, expiresAtMs: number, nowMs: number) {
  const elapsedMs = Math.max(0, nowMs - state.startedAtEpochMs);
  const isSessionExpired = nowMs >= expiresAtMs;
  const plannedDeadline = state.totalDurationSeconds === null ? null : state.startedAtEpochMs + state.totalDurationSeconds * 1000;
  const clampedBySessionExpiry = plannedDeadline !== null && plannedDeadline > expiresAtMs;
  const remainingMs = plannedDeadline === null ? null : Math.max(0, Math.min(plannedDeadline, expiresAtMs) - nowMs);
  const seconds = remainingMs === null ? Math.floor(elapsedMs / 1000) : Math.ceil(remainingMs / 1000);
  return {
    remainingMs,
    elapsedMs,
    formatted: `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`,
    urgency: remainingMs === null || remainingMs > 600_000 ? 'normal' : remainingMs > 120_000 ? 'warning' : 'critical',
    isTimeUp: remainingMs === 0 && !isSessionExpired,
    isSessionExpired,
    clampedBySessionExpiry,
  } as const;
}
