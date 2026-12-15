export const queryKeys = {
  me: () => ['me'] as const,
  learner: {
    all: () => ['learner'] as const,
    profile: () => ['learner', 'profile'] as const,
    preferences: () => ['learner', 'preferences'] as const,
  },
  entitlements: {
    all: () => ['entitlements'] as const,
  },
  mediaWarmup: () => ['media-warmup'] as const,
  vocabulary: {
    all: () => ['vocabulary'] as const,
    packs: (params?: Record<string, unknown>) => ['vocabulary', 'packs', params ?? {}] as const,
    units: (packId?: string) => ['vocabulary', 'units', packId ?? 'all'] as const,
    pack: (packId: string) => ['vocabulary', 'pack', packId] as const,
    unit: (unitId: string) => ['vocabulary', 'unit', unitId] as const,
    flashcards: () => ['vocabulary', 'flashcards'] as const,
    flashcardDeck: (input: { packId?: string; unitId?: string; scope: string; limit: number }) => ['vocabulary', 'flashcards', input] as const,
    sessions: () => ['vocabulary', 'sessions'] as const,
    sessionList: (params?: { packId?: string; unitId?: string; status?: string; page?: number; size?: number }) =>
      ['vocabulary', 'sessions', 'list', params ?? {}] as const,
    session: (id: string) => ['vocabulary', 'sessions', id] as const,
    due: () => ['vocabulary', 'due'] as const,
    dueList: (params?: { collectionId?: string; page?: number; size?: number }) =>
      ['vocabulary', 'due', params ?? {}] as const,
    collections: () => ['vocabulary', 'collections'] as const,
    collectionItems: (collectionId: string, params?: { q?: string; page?: number; size?: number }) =>
      ['vocabulary', 'collections', collectionId, 'items', params ?? {}] as const,
    savedItems: (params?: Record<string, unknown>) => ['vocabulary', 'saved-items', params ?? {}] as const,
    savedMemberships: (cardId?: string | null) => ['vocabulary', 'saved-items', 'memberships', cardId] as const,
    savedStatus: (targets: readonly unknown[]) => ['vocabulary', 'saved-items', 'status', targets] as const,
  },
  curriculum: {
    all: () => ['curriculum'] as const,
    paths: () => ['curriculum', 'paths'] as const,
    path: (pathId: string) => ['curriculum', 'paths', pathId] as const,
    continueLearning: () => ['curriculum', 'continue'] as const,
  },
  gamification: {
    all: () => ['gamification'] as const,
    summary: () => ['gamification', 'summary'] as const,
    missions: () => ['gamification', 'missions'] as const,
    achievements: () => ['gamification', 'achievements'] as const,
    ledger: (page = 0) => ['gamification', 'ledger', page] as const,
  },
  notifications: {
    all: () => ['notifications'] as const,
    unreadCount: () => ['notifications', 'unread-count'] as const,
    feed: (unreadOnly = false) => ['notifications', 'feed', { unreadOnly }] as const,
  },
  analytics: {
    all: () => ['analytics'] as const,
    overview: () => ['analytics', 'overview'] as const,
  },
  lessons: {
    all: () => ['lessons'] as const,
    list: (params?: Record<string, unknown>) => ['lessons', 'list', params ?? {}] as const,
    personalAll: () => ['lessons', 'personal'] as const,
    personal: (link = '') => ['lessons', 'personal', link] as const,
    personalStatus: (lessonId: string) => ['lessons', 'personal', 'status', lessonId] as const,
    personalInspect: (link: string) => ['lessons', 'personal', 'inspect', link] as const,
    detail: (lessonId: string) => ['lessons', 'detail', lessonId] as const,
    activity: (lessonId: string, activityId: string, params?: Record<string, unknown>) =>
      ['lessons', 'detail', lessonId, 'activity', activityId, params ?? {}] as const,
    attempts: (
      lessonId: string,
      params?: { activityId?: string; activityType?: string; sentenceId?: string; page?: number; size?: number },
    ) => ['lessons', 'detail', lessonId, 'attempts', params ?? {}] as const,
    shadowingConstraints: (lessonId: string, activityId: string, sentenceId: string, revision: number) =>
      ['lessons', 'detail', lessonId, 'shadowing', activityId, sentenceId, 'constraints', revision] as const,
    shadowingAttempt: (attemptId: string) => ['lessons', 'shadowing-attempt', attemptId] as const,
  },
  lexicon: {
    search: (q: string) => ['lexicon', 'search', q] as const,
    entry: (id: string) => ['lexicon', 'entry', id] as const,
    byHeadword: (headwordId: string) => ['lexicon', 'headword', headwordId] as const,
  },
  assessment: {
    all: () => ['assessment'] as const,
    sessions: (
      domain: 'grammar' | 'toeic',
      params?: { status?: 'OPEN' | 'SUBMITTED' | 'EXPIRED'; catalogId?: string; page?: number; size?: number },
    ) => (params ? (['assessment', 'sessions', domain, params] as const) : (['assessment', 'sessions', domain] as const)),
    session: (sessionId: string) => ['assessment', 'session', sessionId] as const,
  },
  toeic: {
    all: () => ['toeic'] as const,
    catalogFilters: () => ['toeic', 'catalog', 'filters'] as const,
    catalogPage: (size: number, filter?: { year?: number; accessMode?: 'PUBLIC' | 'FEATURE' }) =>
      ['toeic', 'catalog', 'page', size, filter ?? {}] as const,
    detail: (testId: string) => ['toeic', 'detail', testId] as const,
  },
  grammar: {
    all: () => ['grammar'] as const,
    catalogs: (kind: 'topic' | 'subtopic' | 'bank', params?: { parentId?: string; page?: number; size?: number }) =>
      ['grammar', 'catalogs', kind, params ?? {}] as const,
    detail: (kind: 'topic' | 'subtopic' | 'bank', id: string) =>
      ['grammar', 'detail', kind, id] as const,
    difficultyLevels: () => ['grammar', 'difficulty-levels'] as const,
    difficultyLevel: (level: number) => ['grammar', 'difficulty-levels', level] as const,
  },
  chat: {
    all: () => ['chat'] as const,
    conversations: () => ['chat', 'conversations'] as const,
    conversation: (id: string) => ['chat', 'conversation', id] as const,
  },
} as const;
