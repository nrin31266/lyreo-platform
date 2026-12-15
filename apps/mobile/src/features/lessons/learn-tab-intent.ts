export type LearnTabTarget = 'explore' | 'mine';

let pendingLearnTab: LearnTabTarget | null = null;

/** Stores an explicit tab switch for the Learn screen so stack pops land on the requested tab without replacing routes. */
export function requestLearnTab(tab: LearnTabTarget): void {
  pendingLearnTab = tab;
}

/** Reads and clears any pending tab intent when the Learn screen regains focus. */
export function consumePendingLearnTab(): LearnTabTarget | null {
  const next = pendingLearnTab;
  pendingLearnTab = null;
  return next;
}
