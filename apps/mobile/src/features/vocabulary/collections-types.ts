import type { IntervalPreviews } from './flashcard-types';

export type CollectionCoverPreset =
  | 'BLUE_BOOK'
  | 'AMBER_STAR'
  | 'EMERALD_LEAF'
  | 'SKY_GLOBE'
  | 'ORANGE_FLAME'
  | 'RED_HEART';

export type SrsState = 'NEW' | 'DUE' | 'LEARNING' | 'MASTERED';

export type VocabularyCollection = {
  id: string;
  name: string;
  isDefault: boolean;
  coverPreset: string;
  itemCount: number;
  dueCount: number;
  createdAt: string;
  updatedAt: string;
};

export type CollectionItem = {
  id: string;
  learnerId: string;
  headwordId: string | null;
  dedupKey: string;
  term: string;
  partOfSpeech: string | null;
  meaningVi: string | null;
  definitionEn: string | null;
  ipa: string | null;
  contextSentence: string | null;
  contextTranslationVi: string | null;
  sourceContextType: string | null;
  sourceContextId: string | null;
  sourceEntryId: string | null;
  senseIndex: number | null;
  sourceRevision: number | null;
  audioAssetId: string | null;
  imageAssetId: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  srsState: SrsState;
  nextReviewAt: string;
  stability: number;
  difficulty: number;
  lapseCount: number;
  reviewCount: number;
  addedAt: string;
  collectionIds: string[];
};

export type CollectionItemsPage = {
  items: CollectionItem[];
  page: number;
  size: number;
  total: number;
  hasMore: boolean;
};

export type DueCard = {
  id: string;
  learnerId: string;
  headwordId: string | null;
  term: string;
  partOfSpeech: string | null;
  meaningVi: string | null;
  definitionEn: string | null;
  ipa: string | null;
  contextSentence: string | null;
  contextTranslationVi: string | null;
  sourceContextType: string | null;
  sourceContextId: string | null;
  sourceEntryId: string | null;
  senseIndex: number | null;
  audioAssetId: string | null;
  imageAssetId: string | null;
  audioUrl: string | null;
  imageUrl: string | null;
  nextReviewAt: string;
  stability: number;
  difficulty: number;
  lapseCount: number;
  reviewCount: number;
  srsState: SrsState | null;
  intervalPreviews: IntervalPreviews;
};

export type DueCardsPage = {
  items: DueCard[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export type CardReviewResponse = {
  cardId: string;
  nextReviewAt: string;
  stability: number;
  difficulty: number;
  srsState: SrsState | null;
  reviewCount: number;
  lapseCount: number;
  intervalPreviews: IntervalPreviews;
};

export type MoveItemsResult = {
  movedCount: number;
  sourceCollectionId: string;
  targetCollectionId: string;
};
