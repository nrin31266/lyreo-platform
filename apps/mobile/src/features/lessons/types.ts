import type { DisplayTiming } from '@/features/preferences/api';

export type LessonSourceType = 'TEXT' | 'AUDIO' | 'YOUTUBE';
export type LessonActivityType = 'WATCH' | 'DICTATION' | 'SHADOWING';
export type LessonProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
export type DictationHintLevel = 'NONE' | 'EASY' | 'MEDIUM';

export type LessonCategory = {
  id: string;
  name: string;
  translations: Record<string, string>;
};

export type LessonCategoryFilter = LessonCategory & {
  lessonCount: number;
};

export type LessonChannelFilter = {
  channelId: string;
  title: string;
  avatarUrl: string | null;
  lessonCount: number;
};

export type LessonProgress = {
  status: LessonProgressStatus;
  startedAt: string | null;
  completedAt: string | null;
  lastActivityAt: string | null;
  completedActivities: number;
  totalPracticeActivities: number;
};

export type LessonActivityQuickItem = {
  id: string;
  activityType: LessonActivityType;
  status: LessonProgressStatus;
  completedItems: number;
  totalItems: number;
};

export type LessonCatalogItem = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  sourceType: LessonSourceType;
  cefr: string | null;
  contentType: string | null;
  revision: number;
  durationMs: number | null;
  audioReady: boolean;
  channelId: string | null;
  channelTitle: string | null;
  categories: LessonCategory[];
  activities: LessonActivityType[];
  activityItems?: LessonActivityQuickItem[];
  sentenceCount: number;
  progress: LessonProgress;
  updatedAt: string;
  accessMode: 'PUBLIC' | 'FEATURE';
  requiredFeatureKey: string | null;
  locked: boolean;
};

export type LessonCatalogPage = {
  items: LessonCatalogItem[];
  total: number;
  page: number;
  size: number;
  hasMore: boolean;
};

export type LessonActivityProgress = {
  id: string;
  activityType: LessonActivityType;
  position: number;
  enabled: boolean;
  status: LessonProgressStatus;
  completedItems: number;
  totalItems: number;
  bestScore: number | null;
  startedAt: string | null;
  completedAt: string | null;
  lastPracticedAt: string | null;
};

export type LessonSentenceSummary = {
  id: string;
  position: number;
  audioStartMs: number | null;
  audioEndMs: number | null;
  wordCount: number;
  dictationSelected: boolean;
  shadowingSelected: boolean;
};

export type LessonDetail = {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  sourceType: LessonSourceType;
  revision: number;
  videoId: string | null;
  sourceStartMs: number | null;
  sourceEndMs: number | null;
  audioReady: boolean;
  cefr: string | null;
  contentType: string | null;
  accent: string | null;
  locale: string | null;
  channelId: string | null;
  channelTitle: string | null;
  categories: LessonCategory[];
  progress: LessonProgress;
  activities: LessonActivityProgress[];
  sentences: LessonSentenceSummary[];
  updatedAt: string;
  accessMode: 'PUBLIC' | 'FEATURE';
  requiredFeatureKey: string | null;
  locked: boolean;
};

export type LessonWord = {
  position: number;
  surfaceText: string;
  startMs: number;
  endMs: number;
  charStart: number;
  charEnd: number;
  tokenStart: number;
  tokenEnd: number;
  masked: boolean;
};

export type LessonAnnotation = {
  tokenStart: number;
  tokenEnd: number;
  surface: string;
  label: string;
  explanation: string;
  importance: string | null;
  canonicalForm: string | null;
  headwordId: string | null;
};

export type LessonNote = {
  tokenStart: number;
  tokenEnd: number;
  text: string;
  kind: string;
};

export type LessonThoughtGroup = {
  tokenStart: number;
  tokenEnd: number;
};

export type LessonSentence = {
  id: string;
  position: number;
  audioStartMs: number | null;
  audioEndMs: number | null;
  text: string;
  expectedText?: string | null;
  attempted: boolean;
  words: LessonWord[];
  properNounHints: Array<{ tokenIndex: number; surfaceText: string }>;
  translation?: string | null;
  ipa?: string | null;
  ipaAccent?: string | null;
  ipaVersion?: string | null;
  vocabulary: LessonAnnotation[];
  grammar: LessonAnnotation[];
  notes: LessonNote[];
  thoughtGroups: LessonThoughtGroup[];
  latestScore?: number | null;
  bestScore?: number | null;
  latestAttempt?: {
    attemptId: string;
    serverScore: number;
    answerText: string;
    createdAt: string;
  } | null;
  wordPool: string[];
};

export type LessonActivity = {
  lessonId: string;
  revision: number;
  videoId: string | null;
  sourceStartMs: number | null;
  sourceEndMs: number | null;
  audioReady: boolean;
  activity: LessonActivityProgress;
  hintLevel: DictationHintLevel | null;
  properNounHints: boolean | null;
  sentences: LessonSentence[];
};

export type DictationTokenOperation = {
  operation: 'MATCH' | 'INSERT' | 'DELETE' | 'SUBSTITUTE';
  expected: string | null;
  actual: string | null;
};

export type DictationAttemptResult = {
  attemptId: string;
  serverScore: number;
  expectedText: string;
  diff: DictationTokenOperation[];
  sentence: LessonSentence;
  completedItems: number;
  totalItems: number;
  activityCompleted: boolean;
  lessonCompleted: boolean;
};

export type DictationProgressResult = {
  matched: boolean;
  revealed: boolean;
  matchedWords: number;
  totalWords: number;
  matchedPrefix: string;
  nextHintWord: string | null;
  maskedTail: string;
  firstWrongWordIndex: number | null;
  expectedText: string | null;
  translation: string | null;
  sentence: LessonSentence | null;
  completedItems: number | null;
  totalItems: number | null;
  activityCompleted: boolean;
  lessonCompleted: boolean;
};

export type StudyDisplayPreferences = {
  thoughtGroups: boolean;
  karaokeHighlighting: boolean;
  translation: DisplayTiming;
  sentenceIpa: DisplayTiming;
  vocabularyNotes: DisplayTiming;
  grammarNotes: DisplayTiming;
};
