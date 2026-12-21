import type { ApiClient } from '@/api/client';
import type { LessonActivityQuickItem, LessonProgressStatus, LessonSourceType } from './types';

export type PersonalVideo = { videoId: string; durationMs: number; title: string; embedAllowed: boolean; thumbnailUrl?: string | null };
export type PersonalLessonState = 'READY' | 'FAILED' | 'QUEUED' | 'RUNNING' | 'RETRY_WAIT';
export type PersonalLessonEntry = {
  id: string; title: string; videoId?: string | null; startMs: number; endMs: number; saved: boolean;
  state: PersonalLessonState; step?: string | null; error?: string | null; jobId?: string | null;
  operation?: string | null; progress?: number | null; startedAt?: string | null; imageUrl?: string | null;
  cefr?: string | null; channelTitle?: string | null; sourceType?: LessonSourceType | null;
  origin?: 'CREATED' | 'SAVED' | null; sentenceCount?: number | null;
  progressSummary?: { status: LessonProgressStatus; completedActivities?: number; totalPracticeActivities?: number } | null;
  activityItems?: LessonActivityQuickItem[] | null;
};
export type PersonalLibrary = { items: PersonalLessonEntry[]; remaining: number; dailyLimit: number; resetAt: string };
export type PersonalCreateResponse = { id: string };
export const PERSONAL_MIN_DURATION_MS = 30_000;
export const PERSONAL_MAX_DURATION_MS = 720_000;

export function isPersonalPending(entry?: Pick<PersonalLessonEntry, 'state'> | null) { return !!entry && ['QUEUED', 'RUNNING', 'RETRY_WAIT'].includes(entry.state); }

const base = '/api/v1/lessons/mine';
export function getPersonalLibrary(api: ApiClient, link = '', signal?: AbortSignal) {
  const query = link ? `?link=${encodeURIComponent(link)}` : '';
  return api.request<PersonalLibrary>(base + query, { signal });
}
export function inspectPersonalVideo(api: ApiClient, link: string, signal?: AbortSignal) {
  return api.request<PersonalVideo>(base + '/inspect', { method: 'POST', body: JSON.stringify({ link }), signal, timeoutMs: 60_000 });
}
export function getPersonalStatus(api: ApiClient, id: string, signal?: AbortSignal) { return api.request<PersonalLessonEntry>(`${base}/${id}`, { signal }); }
export function createPersonalLesson(api: ApiClient, link: string, startMs: number, endMs: number, idempotencyKey = crypto.randomUUID()) {
  return api.request<PersonalCreateResponse>(base, { method: 'POST', body: JSON.stringify({ link, startMs, endMs }), idempotencyKey, timeoutMs: 60_000 });
}
export function removePersonalLesson(api: ApiClient, id: string) {
  return api.binary(`${base}/${id}`, { method: 'DELETE' });
}
export function cancelPersonalLesson(api: ApiClient, id: string) {
  return api.binary(`${base}/${id}/cancel`, { method: 'POST' });
}

// Forward the video identifier only. Share URLs can carry tracking or playlist parameters.
export function extractYouTubeLink(raw: string) {
  const text = raw.trim();
  if (!text || text.length > 2048 || /[\s\\]/.test(text)) return '';
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : 'https://' + text);
    if (url.username || url.password || !['', '80', '443'].includes(url.port)) return '';
    const host = url.hostname.replace(/^www\./, '');
    let id = '';
    if (host === 'youtu.be') id = url.pathname.slice(1);
    else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      const videos = url.searchParams.getAll('v');
      if (url.pathname === '/watch' && videos.length === 1) id = videos[0];
      else id = /^\/(?:embed|shorts|live)\/([^/]+)$/.exec(url.pathname)?.[1] ?? '';
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? 'https://youtu.be/' + id : '';
  } catch { return ''; }
}

export function formatClockMs(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const fraction = ms % 1000;
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') +
    (fraction ? '.' + String(fraction).padStart(3, '0') : '');
}
export function parseClockMs(text: string) {
  const m = /^(\d{1,3}):([0-5]\d)(?:[.,](\d{1,3}))?$/.exec(text.trim());
  return m ? (+m[1] * 60 + +m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0')) : NaN;
}

export function validClip(start: number, end: number, duration: number) {
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end <= duration &&
    end - start >= PERSONAL_MIN_DURATION_MS && end - start <= PERSONAL_MAX_DURATION_MS;
}
