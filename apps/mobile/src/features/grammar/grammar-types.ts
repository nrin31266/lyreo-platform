import type { GrammarCatalogKind, GrammarQuizMode } from '@/navigation/grammar-route';

export type GrammarCatalogItem = {
  id: string;
  kind: GrammarCatalogKind;
  title: string;
  titleEn: string | null;
  description: string | null;
  descriptionEn: string | null;
  parentId: string | null;
  questionCount: number;
  accessMode: string;
  locked: boolean;
  requiredFeatureKey: string | null;
  lockReason: string | null;
  icon?: string | null;
  orderIndex?: number | null;
  difficultyLevel?: number | null;
  year?: number | null;
};

export type GrammarCatalogPage = {
  items: GrammarCatalogItem[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export type GrammarDifficultyLevel = {
  level: number;
  catalogId: string;
  nameVi: string;
  nameEn: string;
  descriptionVi: string | null;
  questionCount: number;
};

export type StartGrammarCatalogSessionInput = {
  kind: GrammarCatalogKind;
  id: string;
  limit: number;
  mode?: GrammarQuizMode;
  itemIds?: string[];
  subtopicIds?: string[];
  idempotencyKey: string;
};

export type StartGrammarDifficultySessionInput = {
  level: number;
  limit: number;
  mode?: GrammarQuizMode;
  itemIds?: string[];
  idempotencyKey: string;
};
