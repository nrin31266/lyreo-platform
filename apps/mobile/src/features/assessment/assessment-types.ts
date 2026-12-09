export type AssessmentDomain = 'grammar' | 'toeic';

export type AssessmentSessionMode = 'STUDY' | 'PRACTICE' | 'DRILL' | 'FULL_TEST';

export type AssessmentSessionStatus = 'OPEN' | 'SUBMITTED' | 'EXPIRED';

export type AssessmentOption = {
  key: string;
  text: string;
};

export type AssessmentMedia = {
  assetId: string;
  role: 'audio' | 'image';
};

export type AssessmentQuestionContent = {
  title: string | null;
  kind: string;
  options: AssessmentOption[];
  correctOption: string | null;
  difficultyLevel: number | null;
  explanationVi: string | null;
  translationVi: string | null;
  answerTranslationVi: string | null;
  vocabularyNote: string | null;
  transcriptEn: string | null;
  media: AssessmentMedia[];
  combinedTranslationVi?: string | null;
};

export type AssessmentQuestionView = {
  id: string;
  itemId: string;
  part: number;
  number: number;
  groupId: string | null;
  text: string | null;
  options: AssessmentOption[];
  media: AssessmentMedia[];
  gapNumber: number | null;
  difficultyLevel?: number | null;
};

export type AssessmentGroupView = {
  id: string;
  part: number;
  documents: string[];
  media: AssessmentMedia[];
};

export type AssessmentGroup = AssessmentGroupView & {
  transcriptEn?: string | null;
  translationVi?: string | null;
  vocabularyNoteVi?: string | null;
};

export type ToeicSharedDirection = {
  code: string;
  sortOrder: number;
  titleEn: string;
  titleVi: string;
  bodyEn: string;
  bodyVi: string;
  audioAssetId: string;
  durationSeconds: number;
  sampleImageAssetId: string | null;
  sampleCaptionEn: string | null;
  sampleCaptionVi: string | null;
};

export type AssessmentFeedback = {
  id: string;
  itemId: string;
  part: number;
  number: number;
  answer: string | null;
  correctAnswer: string | null;
  correct: boolean;
  explanationVi: string | null;
  translationVi: string | null;
  groupId: string | null;
  content: AssessmentQuestionContent;
  gapNumber: number | null;
};

export type AssessmentResult = {
  listeningCorrect: number;
  listeningTotal: number;
  readingCorrect: number;
  readingTotal: number;
  correct: number;
  total: number;
  accuracyPercent: number;
  listeningScaledScore: number | null;
  readingScaledScore: number | null;
  totalScaledScore: number | null;
  questions: AssessmentFeedback[];
  groups: AssessmentGroup[];
};

export type AssessmentScoreSummary = {
  listeningCorrect: number;
  listeningTotal: number;
  readingCorrect: number;
  readingTotal: number;
  correct: number;
  total: number;
  accuracyPercent: number;
  listeningScaledScore: number | null;
  readingScaledScore: number | null;
  totalScaledScore: number | null;
};

export type AssessmentFullAudioCue = {
  part: number;
  firstQuestion: number;
  lastQuestion: number;
  startMs: number;
  endMs: number;
};

export type AssessmentSessionView = {
  id: string;
  domain: AssessmentDomain;
  catalogId: string | null;
  mode: string;
  revision: number;
  status: AssessmentSessionStatus;
  createdAt: string;
  expiresAt: string;
  title: string;
  questions: AssessmentQuestionView[];
  groups: AssessmentGroupView[];
  answers: Record<string, string>;
  result: AssessmentResult | null;
  checkedFeedback?: AssessmentFeedback[];
  listeningDurationSeconds?: number | null;
  readingDurationSeconds?: number | null;
  fullListeningAudioAssetId?: string | null;
  fullListeningAudioDurationSeconds?: number | null;
  fullListeningAudioCues?: AssessmentFullAudioCue[] | null;
  directions?: ToeicSharedDirection[] | null;
};

export type AssessmentCheckResponse = {
  revision: number;
  feedback: AssessmentFeedback;
};

export type AssessmentSessionHistory = {
  id: string;
  catalogId: string | null;
  title: string;
  mode: string;
  status: AssessmentSessionStatus;
  createdAt: string;
  submittedAt: string | null;
  result: AssessmentScoreSummary | null;
  expiresAt?: string | null;
};

export type AssessmentHistoryPage = {
  items: AssessmentSessionHistory[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};
