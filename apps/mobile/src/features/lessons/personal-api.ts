import type { ApiClient } from '@/api/client';
import type {
  LessonActivityQuickItem,
  LessonCatalogItem,
  LessonProgressStatus,
  LessonSourceType,
} from './types';

export type PersonalVideo = {
  videoId: string;
  durationMs: number;
  title: string;
  embedAllowed: boolean;
};

export type PersonalLessonState = 'READY' | 'FAILED' | 'QUEUED' | 'RUNNING' | 'RETRY_WAIT';

export type PersonalLessonEntry = {
  id: string;
  title: string;
  videoId?: string | null;
  startMs: number;
  endMs: number;
  saved: boolean;
  state: PersonalLessonState;
  step?: string | null;
  error?: string | null;
  jobId?: string | null;
  operation?: string | null;
  progress?: number | null;
  startedAt?: string | null;
  imageUrl?: string | null;
  cefr?: string | null;
  channelTitle?: string | null;
  sourceType?: LessonSourceType | null;
  origin?: 'CREATED' | 'SAVED' | null;
  sentenceCount?: number | null;
  progressSummary?: {
    status: LessonProgressStatus;
    completedActivities: number;
    totalPracticeActivities: number;
  } | null;
  activityItems?: LessonActivityQuickItem[] | null;
};

export type PersonalLibrary = {
  items: PersonalLessonEntry[];
  remaining: number;
  dailyLimit: number;
};

export const PERSONAL_MIN_DURATION_MS = 30_000;
export const PERSONAL_MAX_DURATION_MS = 720_000;

export function isPersonalPending(entry?: Partial<Pick<PersonalLessonEntry, 'state'>> | null): boolean {
  return entry?.state === 'QUEUED' || entry?.state === 'RUNNING' || entry?.state === 'RETRY_WAIT';
}

export function extractYouTubeLink(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(trimmed)) {
    return '';
  }
  return /^https?:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function formatClockMs(ms: number): string {
  const safeMs = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function parseClockMs(text: string): number {
  const parts = /^(\d{1,3}):([0-5]\d)$/.exec(text.trim());
  return parts ? (+parts[1] * 60 + +parts[2]) * 1000 : NaN;
}

export type PersonalErrorKey =
  | 'personal.busy'
  | 'personal.active'
  | 'personal.daily'
  | 'personal.rangeBusy'
  | 'personal.failed';

export function personalErrorKey(error: unknown): PersonalErrorKey {
  if (error && typeof error === 'object') {
    if ('kind' in error && (error as { kind?: string }).kind === 'rateLimited') return 'personal.busy';
    if ('limitType' in error) {
      switch ((error as { limitType?: string }).limitType) {
        case 'ACTIVE':
          return 'personal.active';
        case 'DAILY':
          return 'personal.daily';
        case 'QUEUE':
          return 'personal.busy';
        case 'RANGE':
          return 'personal.rangeBusy';
      }
    }
  }
  return 'personal.failed';
}

export type PersonalStageCode = 'AUDIO' | 'TRANSCRIPT' | 'ALIGN' | 'CONTENT' | 'FINALIZE';

export type PersonalStageState = 'done' | 'running' | 'waiting' | 'error';

export type PersonalStageDescriptionKey = `personal.stageDescriptions.${PersonalStageCode}`;

export type PersonalStepKey =
  | 'personal.READY'
  | 'personal.QUEUED'
  | 'personal.RETRY_WAIT'
  | `personal.stages.${PersonalStageCode}`
  | 'personal.steps.SOURCE_PREPARE'
  | 'personal.steps.FETCHING_CAPTIONS'
  | 'personal.steps.TRANSCRIBING'
  | 'personal.steps.ALIGNING'
  | 'personal.steps.GENERATING_CONTENT'
  | 'personal.steps.GENERATING_IPA'
  | 'personal.steps.CHECKPOINT_SAVED';

export type PersonalStageItem = {
  code: PersonalStageCode;
  state: PersonalStageState;
  detailKey: PersonalStageDescriptionKey;
};

const STAGE_ORDER: PersonalStageCode[] = ['AUDIO', 'TRANSCRIPT', 'ALIGN', 'CONTENT', 'FINALIZE'];

export function resolvePersonalStageIndex(entry: PersonalLessonEntry): number {
  if (entry.operation === 'CONTENT') {
    if (entry.step === 'GENERATING_IPA' || entry.step === 'CHECKPOINT_SAVED') return 4;
    return 3;
  }
  if (entry.operation === 'ALIGN') {
    return 2;
  }
  switch (entry.step) {
    case 'FETCHING_CAPTIONS':
    case 'TRANSCRIBING':
      return 1;
    case 'ALIGNING':
      return 2;
    case 'GENERATING_CONTENT':
      return 3;
    case 'GENERATING_IPA':
    case 'CHECKPOINT_SAVED':
      return 4;
    default:
      return 0;
  }
}

export function buildPersonalStages(entry: PersonalLessonEntry): {
  stages: PersonalStageItem[];
  overallPercent: number;
  currentStepKey: PersonalStepKey;
  activeStageIndex: number;
} {
  if (entry.state === 'READY') {
    return {
      stages: STAGE_ORDER.map((code) => ({
        code,
        state: 'done' as const,
        detailKey: `personal.stageDescriptions.${code}` as const,
      })),
      overallPercent: 100,
      currentStepKey: 'personal.READY',
      activeStageIndex: STAGE_ORDER.length - 1,
    };
  }

  const activeIdx = resolvePersonalStageIndex(entry);
  const activeCode = STAGE_ORDER[activeIdx];
  const isError = entry.state === 'FAILED';
  const stepMap = {
    SOURCE_PREPARE: 'personal.steps.SOURCE_PREPARE',
    FETCHING_CAPTIONS: 'personal.steps.FETCHING_CAPTIONS',
    TRANSCRIBING: 'personal.steps.TRANSCRIBING',
    ALIGNING: 'personal.steps.ALIGNING',
    GENERATING_CONTENT: 'personal.steps.GENERATING_CONTENT',
    GENERATING_IPA: 'personal.steps.GENERATING_IPA',
    CHECKPOINT_SAVED: 'personal.steps.CHECKPOINT_SAVED',
  } as const;
  const stepKey: PersonalStepKey = entry.step && entry.step in stepMap
    ? stepMap[entry.step as keyof typeof stepMap]
    : entry.state === 'QUEUED'
      ? 'personal.QUEUED'
      : entry.state === 'RETRY_WAIT'
        ? 'personal.RETRY_WAIT'
        : (`personal.stages.${activeCode}` as const);

  const rawProgress = Math.max(0, Math.min(100, entry.progress ?? 0));
  const stageFraction = rawProgress > 0 ? Math.min(0.92, Math.max(0.25, rawProgress / 100)) : 0.28;
  const overallPercent = isError
    ? Math.max(10, Math.round((activeIdx / STAGE_ORDER.length) * 100))
    : entry.state === 'QUEUED'
      ? 5
      : Math.min(97, Math.round(((activeIdx + stageFraction) / STAGE_ORDER.length) * 100));

  const stages: PersonalStageItem[] = STAGE_ORDER.map((code, index) => {
    if (index < activeIdx) {
      return { code, state: 'done', detailKey: `personal.stageDescriptions.${code}` as const };
    }
    if (index === activeIdx) {
      return {
        code,
        state: isError ? 'error' : 'running',
        detailKey: `personal.stageDescriptions.${code}` as const,
      };
    }
    return { code, state: 'waiting', detailKey: `personal.stageDescriptions.${code}` as const };
  });

  return { stages, overallPercent, currentStepKey: stepKey, activeStageIndex: activeIdx };
}

export function personalEntryToCatalogSummary(entry: PersonalLessonEntry): LessonCatalogItem {
  const activityItems = entry.activityItems ?? [];
  const activities = activityItems.length > 0
    ? activityItems.map((item) => item.activityType)
    : ['WATCH', 'DICTATION', 'SHADOWING'] as LessonCatalogItem['activities'];
  const fallbackImage = entry.videoId ? `https://i.ytimg.com/vi/${entry.videoId}/hqdefault.jpg` : null;

  return {
    id: entry.id,
    title: entry.title,
    description: null,
    imageUrl: entry.imageUrl ?? fallbackImage,
    sourceType: entry.sourceType ?? 'YOUTUBE',
    cefr: entry.cefr ?? 'UNKNOWN',
    contentType: null,
    revision: 0,
    durationMs: entry.endMs > entry.startMs ? entry.endMs - entry.startMs : null,
    audioReady: entry.state === 'READY',
    channelId: null,
    channelTitle: entry.channelTitle ?? null,
    categories: [],
    activities,
    activityItems,
    sentenceCount: entry.sentenceCount ?? 0,
    progress: {
      status: entry.progressSummary?.status ?? 'NOT_STARTED',
      startedAt: null,
      completedAt: null,
      lastActivityAt: null,
      completedActivities: entry.progressSummary?.completedActivities ?? 0,
      totalPracticeActivities: entry.progressSummary?.totalPracticeActivities ?? 2,
    },
    updatedAt: entry.startedAt ?? '',
    accessMode: 'PUBLIC',
    requiredFeatureKey: null,
    locked: false,
  };
}

export function upsertPersonalEntryInLibrary(
  existing: PersonalLibrary | undefined,
  next: PersonalLessonEntry,
  options?: { decrementRemaining?: boolean; fallbackQuota?: { remaining: number; dailyLimit: number } },
): PersonalLibrary | undefined {
  if (!existing) {
    if (!options?.fallbackQuota) return undefined;
    return {
      items: [next],
      remaining: options.decrementRemaining
        ? Math.max(0, options.fallbackQuota.remaining - 1)
        : options.fallbackQuota.remaining,
      dailyLimit: options.fallbackQuota.dailyLimit,
    };
  }
  const idx = existing.items.findIndex((item) => item.id === next.id);
  if (idx >= 0) {
    const prev = existing.items[idx];
    const merged: PersonalLessonEntry = {
      ...prev,
      ...next,
      title: next.title || prev.title,
      imageUrl: next.imageUrl ?? prev.imageUrl,
      channelTitle: next.channelTitle ?? prev.channelTitle,
      activityItems: next.activityItems?.length ? next.activityItems : prev.activityItems,
    };
    const items = [...existing.items];
    items[idx] = merged;
    return { ...existing, items };
  }
  return {
    ...existing,
    remaining: options?.decrementRemaining ? Math.max(0, existing.remaining - 1) : existing.remaining,
    items: [next, ...existing.items],
  };
}

export function getPersonalLibrary(
  client: ApiClient,
  link = '',
  signal?: AbortSignal,
): Promise<PersonalLibrary> {
  return client.request<PersonalLibrary>(`/api/v1/lessons/mine?link=${encodeURIComponent(link)}`, { signal });
}

export async function getPersonalLessonStatus(
  client: ApiClient,
  lessonId: string,
  signal?: AbortSignal,
): Promise<PersonalLessonEntry> {
  try {
    return await client.request<PersonalLessonEntry>(`/api/v1/lessons/mine/${lessonId}`, { signal });
  } catch (error) {
    // Graceful fallback if connected to an older Core process without GET /mine/{id}.
    if (error && typeof error === 'object' && 'status' in error && (error as { status?: number }).status === 404) {
      const library = await getPersonalLibrary(client, '', signal);
      const found = library.items.find((item) => item.id === lessonId);
      if (found) return found;
    }
    throw error;
  }
}

export function inspectPersonalVideo(
  client: ApiClient,
  link: string,
  signal?: AbortSignal,
): Promise<PersonalVideo> {
  return client.request<PersonalVideo>('/api/v1/lessons/mine/inspect', {
    method: 'POST',
    body: JSON.stringify({ link }),
    signal,
  });
}

export function createPersonalLesson(
  client: ApiClient,
  link: string,
  startMs: number,
  endMs: number,
): Promise<{ id: string }> {
  return client.request<{ id: string }>('/api/v1/lessons/mine', {
    method: 'POST',
    body: JSON.stringify({ link, startMs, endMs }),
  });
}

export function savePersonalLesson(client: ApiClient, lessonId: string): Promise<{ id: string }> {
  return client.request<{ id: string }>(`/api/v1/lessons/mine/${lessonId}/save`, {
    method: 'POST',
  });
}

export function unsavePersonalLesson(client: ApiClient, lessonId: string): Promise<void> {
  return client.request<void>(`/api/v1/lessons/mine/${lessonId}/save`, {
    method: 'DELETE',
  });
}

export function removePersonalLesson(client: ApiClient, lessonId: string): Promise<void> {
  return client.request<void>(`/api/v1/lessons/mine/${lessonId}`, {
    method: 'DELETE',
  });
}

export function cancelPersonalLesson(client: ApiClient, lessonId: string): Promise<void> {
  return client.request<void>(`/api/v1/lessons/mine/${lessonId}/cancel`, {
    method: 'POST',
  });
}
