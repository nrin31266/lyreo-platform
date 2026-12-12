export type ShadowingJobStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'RETRY_WAIT'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED'
  | 'SUCCEEDED'
  | 'FAILED';

export type ShadowingOutcome = 'SCORED' | 'NO_SPEECH';

export type ShadowingWordError = 'NONE' | 'OMISSION' | 'INSERTION' | 'MISPRONUNCIATION';

export type ShadowingSpan = {
  startMs: number | null;
  endMs: number | null;
};

export type ShadowingPhoneme = ShadowingSpan & {
  ipa: string;
  accuracy: number | null;
};

export type ShadowingWord = ShadowingSpan & {
  text: string;
  referenceIndex?: number | null;
  error: ShadowingWordError;
  accuracy: number | null;
  phonemes: ShadowingPhoneme[];
};

export type ShadowingScores = {
  overall: number | null;
  accuracy: number | null;
  fluency: number | null;
  completeness: number | null;
  prosody?: number | null;
};

export type ShadowingAssessmentResult = {
  schemaVersion: number;
  outcome: ShadowingOutcome;
  language?: string;
  durationMs: number;
  transcript: string | null;
  scores: ShadowingScores;
  words: ShadowingWord[];
};

export type ShadowingQuotaSnapshot = {
  quotaAllowed: boolean;
  tier: string | null;
  quotaLimit: number | null;
  quotaRemaining: number | null;
  quotaResetAt: string | null;
  lockReason: string | null;
};

export type ShadowingConstraints = ShadowingQuotaSnapshot & {
  revision: number;
  maxDurationSeconds: number;
  maxUploadBytes: number;
  startMs: number;
  endMs: number;
};

export type ShadowingAccepted = {
  attemptId: string;
  jobId: string;
  expiresAt: string;
  quotaLimit: number | null;
  quotaRemaining: number | null;
  quotaResetAt: string | null;
};

export type ShadowingAttemptView = {
  attemptId: string;
  jobId: string;
  lessonId: string;
  activityId: string;
  sentenceId: string;
  revision: number;
  referenceText: string;
  expiresAt: string;
  audioAvailable: boolean;
  recordingPurgedAt: string | null;
  status: ShadowingJobStatus;
  errorCode: string | null;
  outcome: ShadowingOutcome | null;
  overallScore: number | null;
  result: ShadowingAssessmentResult | null;
  createdAt: string;
};

export type LessonAttemptItem = {
  attemptId: string;
  lessonId: string;
  activityId: string;
  sentenceId: string;
  activityType: 'DICTATION' | 'SHADOWING' | string;
  serverScore: number;
  answerText: string | null;
  expectedText: string | null;
  detail: unknown;
  createdAt: string;
};

export type LessonAttemptPage = {
  items: LessonAttemptItem[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export type PendingShadowingAttempt = {
  attemptId: string;
  jobId: string;
  lessonId: string;
  activityId: string;
  sentenceId: string;
  revision: number;
  expiresAt: string;
  createdAt: string;
};
