// Only the practice in progress can report evidence; opening, leaving, or dwelling on
// a screen never creates any elapsed time. All readings are discarded after batching.
type Evidence = 'answer' | 'play' | 'record';
type Reading = { at: number; tick: number; kind: Evidence; position: number };
export type PracticeDay = { day: number; ms: number };

export function localMidnight(at = Date.now(), offset = 0) {
  const date = new Date(at);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

export function measuredMinutes(value: unknown, day: number): number | null {
  const row = value as Partial<PracticeDay> | null;
  if (row?.day !== day || !Number.isSafeInteger(row.ms) || !row.ms || row.ms < 0 ||
      row.ms > localMidnight(day, 1) - day) return null;
  return Math.floor(row.ms / 60_000);
}

export function createStudyWindow(save: (batch: PracticeDay) => void) {
  let last: Reading | undefined;
  let automaticMs = 0;
  let accrued: PracticeDay | null = null;
  function flush() {
    if (accrued && accrued.ms > 0) save(accrued);
    accrued = null;
  }
  function pause() {
    last = undefined;
    automaticMs = 0;
    flush();
  }
  function add(day: number, ms: number) {
    if (accrued && accrued.day !== day) flush();
    accrued ??= { day, ms: 0 };
    accrued.ms += ms;
    if (accrued.ms >= 15_000) flush();
  }
  function observe(kind: Evidence, position = 0, at = Date.now(), tick = performance.now()) {
    const prior = last;
    last = { at, tick, kind, position };
    if (kind === 'answer') automaticMs = 0;
    if (!prior || prior.kind !== kind) return;
    const wall = at - prior.at;
    const elapsed = tick - prior.tick;
    // Do not bridge idle, frozen apps or wall-clock changes. There is no "last 45s"
    // windfall after a long gap, and no timer running while the app is suspended.
    if (!(wall > 0 && elapsed > 0 && Math.abs(elapsed - wall) < 750 &&
        wall <= (kind === 'answer' ? 45_000 : 3_000))) return;
    let ms = Math.min(wall, Math.round(elapsed));
    if (kind !== 'answer') {
      const movement = position - prior.position;
      // Seeks, buffering, ads and loop boundaries are not evidence of time practiced.
      if (!(movement > 0 && movement <= 3 * elapsed + 500)) return;
      // Even a looping sentence cannot accrue forever if the learner walks away.
      ms = Math.min(ms, 90_000 - automaticMs);
      automaticMs += ms;
    }
    if (!ms) return;
    const day = localMidnight(at);
    const today = Math.min(ms, at - day);
    if (ms > today) add(localMidnight(prior.at), ms - today);
    if (today) add(day, today);
  }
  return { observe, pause };
}
