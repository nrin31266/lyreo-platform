import type { AssessmentGroupView, AssessmentMedia, AssessmentQuestionView } from '@/features/assessment/assessment-types';

export type ToeicSessionMode = 'DRILL' | 'STUDY' | 'FULL_TEST';

export type ToeicPartBreakdown = {
  part: number;
  section: 'LISTENING' | 'READING';
  questionCount: number;
  groupCount: number;
  placementIds: string[];
};

export type ToeicCatalogItem = {
  id: string;
  title: string;
  type: ToeicSessionMode;
  year: number | null;
  questionCount: number;
  listeningDurationSeconds: number | null;
  readingDurationSeconds: number | null;
  accessMode: 'PUBLIC' | 'FEATURE';
  locked: boolean;
  requiredFeatureKey: string | null;
  lockReason: string | null;
  parts: ToeicPartBreakdown[];
  attemptCount?: number;
  bestTotalScaledScore?: number | null;
  bestAccuracyPercent?: number | null;
  openSessionId?: string | null;
};

export type ToeicCatalogPage = {
  items: ToeicCatalogItem[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export type ToeicStep = {
  id: string;
  part: number;
  group?: AssessmentGroupView;
  questions: AssessmentQuestionView[];
  media: AssessmentMedia[];
};
