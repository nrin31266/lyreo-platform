import type { StudyEntry } from './study-types';

export const FLASHCARD_RATINGS = ['AGAIN', 'HARD', 'GOOD', 'EASY'] as const;
export type FlashcardRating = typeof FLASHCARD_RATINGS[number];
export type FlashcardScope = 'DUE_AND_NEW' | 'ALL';
export type IntervalPreviews = Record<
  FlashcardRating,
  { nextReviewAt: string; intervalDays: number; intervalMinutes?: number }
>;
export type FlashcardItem = Omit<StudyEntry, 'id' | 'progressStatus'> & {
  entryId: string; unitId: string; unitLevel: string; srsState: string; reviewCount: number;
  lapseCount: number; stability: number; difficulty: number; nextReviewAt: string | null; intervalPreviews: IntervalPreviews;
};
export type FlashcardDeck = {
  packId: string; unitId: string | null; scope: FlashcardScope;
  counts: { dueAndNewUnit: number | null; allUnit: number | null; dueAndNewPack: number; allPack: number; dueCount: number; newCount: number; learningCount: number; masteredCount: number };
  items: FlashcardItem[];
};
export type FlashcardReview = Pick<FlashcardItem, 'entryId' | 'unitId' | 'srsState' | 'nextReviewAt' | 'stability' | 'difficulty' | 'reviewCount' | 'lapseCount' | 'intervalPreviews'> & { packId: string };
export type FlashcardRequest = { packId?: string; unitId?: string; scope: FlashcardScope; limit: number };
export const asStudyEntry = (item: FlashcardItem): StudyEntry => ({ ...item, id: item.entryId, progressStatus: '' });
export function deckAvailableCount(deck: FlashcardDeck): number {
  return deck.scope === 'ALL' ? deck.counts.allUnit ?? deck.counts.allPack : deck.counts.dueAndNewUnit ?? deck.counts.dueAndNewPack;
}
