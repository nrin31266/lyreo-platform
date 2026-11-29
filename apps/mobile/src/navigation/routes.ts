export type CurriculumContentType =
  | 'LESSON'
  | 'VOCABULARY_REVIEW'
  | 'GRAMMAR_PRACTICE'
  | 'TOEIC_DRILL'
  | 'TOEIC_TEST';

export type CurriculumSliceConfig = {
  activityType?: 'WATCH' | 'DICTATION' | 'SHADOWING';
  sentenceIds?: string[];
  entryIds?: string[];
  subtopicIds?: string[];
  parts?: number[];
  questionCount?: number;
};

export type CurriculumContext = {
  pathId: string;
  itemId: string;
  sectionTitle?: string;
  contentType: CurriculumContentType;
  config?: CurriculumSliceConfig;
};

export const APP_ROUTES = {
  root: '/',
  signIn: '/sign-in',
  register: '/register',
  authCallback: '/auth/callback',
  onboarding: '/(app)/onboarding',
  tabs: {
    root: '/(app)/(tabs)',
    home: '/(app)/(tabs)',
    learn: '/(app)/(tabs)/learn',
    vocabulary: '/(app)/(tabs)/vocabulary',
    practice: '/(app)/(tabs)/practice',
    profile: '/(app)/(tabs)/profile',
  },
  lesson: '/(app)/lesson',
  notifications: '/(app)/notifications',
  progress: '/(app)/progress',
  settings: '/(app)/settings',
  dev: {
    uiKit: '/dev/ui-kit',
    mediaLab: '/dev/media-lab',
  },
} as const;

export function encodeCurriculumContext(context: CurriculumContext): string {
  return JSON.stringify(context);
}

export function parseCurriculumContext(raw: string | string[] | undefined): CurriculumContext | null {
  const serialized = Array.isArray(raw) ? raw[0] : raw;
  if (!serialized) return null;
  try {
    const parsed: unknown = JSON.parse(serialized);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as CurriculumContext).pathId !== 'string' ||
      typeof (parsed as CurriculumContext).itemId !== 'string' ||
      typeof (parsed as CurriculumContext).contentType !== 'string'
    ) {
      return null;
    }
    return parsed as CurriculumContext;
  } catch {
    return null;
  }
}

export function buildLessonRoute(params?: {
  lessonId?: string;
  curriculumContext?: CurriculumContext;
}) {
  return {
    pathname: APP_ROUTES.lesson,
    params: {
      ...(params?.lessonId ? { lessonId: params.lessonId } : {}),
      ...(params?.curriculumContext
        ? { curriculumContext: encodeCurriculumContext(params.curriculumContext) }
        : {}),
    },
  } as const;
}
