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
  /** Optional practice after the enrollment ended. Keep its slice, not a completion claim. */
  practiceOnly?: true;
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
    notifications: '/(app)/(tabs)/notifications',
  },
  lessons: '/(app)/lessons',
  lessonsCreate: '/(app)/lessons/create',
  lessonsPersonalProgress: '/(app)/lessons/personal/[lessonId]',
  curriculum: '/(app)/curriculum',
  lexicon: {
    search: '/(app)/lexicon',
    entry: '/(app)/lexicon-entry',
  },
  vocabulary: {
    pack: '/(app)/vocabulary-pack',
    unit: '/(app)/vocabulary-unit',
    entry: '/(app)/vocabulary-entry',
    flashcards: '/(app)/vocabulary-flashcards',
    guess: '/(app)/vocabulary-guess',
    practice: '/(app)/vocabulary-practice',
    history: '/(app)/vocabulary-history',
    collection: '/(app)/vocabulary-collection',
    due: '/(app)/vocabulary-due',
  },
  grammar: {
    catalog: '/(app)/grammar-catalog',
    session: '/(app)/grammar-session',
    history: '/(app)/grammar-history',
  },
  toeic: {
    collection: '/(app)/toeic-collection',
    detail: '/(app)/toeic-test',
    session: '/(app)/toeic-session',
    history: '/(app)/toeic-history',
  },
  profile: '/(app)/profile',
  profileEdit: '/(app)/profile-edit',
  profileAvatar: '/(app)/profile-avatar',
  plan: '/(app)/plan',
  progress: '/(app)/progress',
  settings: '/(app)/settings',
  sources: '/(app)/sources',
  tutor: '/(app)/tutor',
  tutorConversation: '/(app)/tutor/[conversationId]',
  dev: {
    uiKit: '/dev/ui-kit',
    mediaLab: '/dev/media-lab',
  },
} as const;

export function buildTutorConversationRoute(conversationId: string) {
  return { pathname: APP_ROUTES.tutorConversation, params: { conversationId } } as const;
}

export function parseVocabularyId(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? (raw.length === 1 ? raw[0] : undefined) : raw;
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function buildCurriculumPathRoute(pathId: string) {
  return { pathname: '/(app)/curriculum/[pathId]', params: { pathId } } as const;
}
export const buildVocabularyPackRoute = (packId: string) => ({ pathname: APP_ROUTES.vocabulary.pack, params: { packId } } as const);
export const buildVocabularyUnitRoute = (unitId: string) => ({ pathname: APP_ROUTES.vocabulary.unit, params: { unitId } } as const);
export const buildVocabularyEntryRoute = (unitId: string, entryId: string) => ({ pathname: APP_ROUTES.vocabulary.entry, params: { unitId, entryId } } as const);
export function buildVocabularyFlashcardRoute(input: import('@/features/vocabulary/study-types').VocabularyFlashcardLaunch) {
  const { autoStart, limit, ...rest } = input;
  return {
    pathname: APP_ROUTES.vocabulary.flashcards,
    params: {
      ...rest,
      limit: String(limit),
      ...(autoStart ? { autoStart: '1' } : {}),
    },
  } as const;
}

export function buildVocabularyCollectionRoute(collectionId: string) {
  return { pathname: APP_ROUTES.vocabulary.collection, params: { collectionId } } as const;
}

export function buildVocabularyDueRoute(params?: { collectionId?: string; collectionName?: string; focusCardId?: string }) {
  return {
    pathname: APP_ROUTES.vocabulary.due,
    params: {
      ...(params?.collectionId ? { collectionId: params.collectionId } : {}),
      ...(params?.collectionName ? { collectionName: params.collectionName } : {}),
      ...(params?.focusCardId ? { focusCardId: params.focusCardId } : {}),
    },
  } as const;
}

export function buildVocabularyHistoryRoute(params?: { packId?: string; unitId?: string }) {
  return {
    pathname: APP_ROUTES.vocabulary.history,
    params: {
      ...(params?.packId ? { packId: params.packId } : {}),
      ...(params?.unitId ? { unitId: params.unitId } : {}),
    },
  } as const;
}

/** Lexicon identities are distinct from curated Vocabulary entry IDs. */
export type LexiconEntryTarget =
  | { entryId: string; headwordId?: never }
  | { headwordId: string; entryId?: never };

export function buildLexiconSearchRoute(query?: string) {
  return { pathname: APP_ROUTES.lexicon.search, params: query ? { q: query } : {} } as const;
}

/** MOB-07: pass headwordId when resolved, or open search with the unresolved surface. */
export function buildLexiconEntryRoute(target: LexiconEntryTarget, options?: { senseId?: string; surface?: string }) {
  return {
    pathname: APP_ROUTES.lexicon.entry,
    params: { ...target, ...options },
  } as const;
}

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

export function buildLessonRoute(params: {
  lessonId: string;
  curriculumContext?: CurriculumContext;
}) {
  return {
    pathname: '/(app)/lessons/[lessonId]',
    params: {
      lessonId: params.lessonId,
      ...(params.curriculumContext
        ? { curriculumContext: encodeCurriculumContext(params.curriculumContext) }
        : {}),
    },
  } as const;
}

export function buildLearnTabRoute(tab?: 'explore' | 'mine') {
  return {
    pathname: APP_ROUTES.tabs.learn,
    params: tab ? { tab } : {},
  } as const;
}

export function buildPersonalCreateRoute(link?: string) {
  return {
    pathname: '/(app)/lessons/create',
    params: link ? { link } : {},
  } as const;
}

export function buildPersonalProgressRoute(lessonId: string) {
  return {
    pathname: '/(app)/lessons/personal/[lessonId]',
    params: { lessonId },
  } as const;
}

export function buildLessonActivityRoute(params: {
  lessonId: string;
  activityId: string;
  curriculumContext?: CurriculumContext;
}) {
  return {
    pathname: '/(app)/lessons/[lessonId]/activities/[activityId]',
    params: {
      lessonId: params.lessonId,
      activityId: params.activityId,
      ...(params.curriculumContext
        ? { curriculumContext: encodeCurriculumContext(params.curriculumContext) }
        : {}),
    },
  } as const;
}
