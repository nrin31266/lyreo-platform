import type { Href } from 'expo-router';
import type { ApiClient } from '@/api/client';
import { APP_ROUTES, buildPersonalProgressRoute } from '@/navigation/routes';

export type NotificationCategory = 'SYSTEM' | 'STUDY_REMINDER' | 'REWARD' | 'PROMO';

export type Announcement = {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  publishedAt: string | null;
  read: boolean;
  readAt: string | null;
  actionRoute?: string | null;
};

export type NotificationPage = {
  items: Announcement[];
  page: number;
  hasMore: boolean;
  unreadCount?: number;
};

const inbox = '/api/v1/notifications';

export function getNotificationPage(client: ApiClient, page: number, unreadOnly: boolean, signal?: AbortSignal) {
  return client.request<NotificationPage>(`${inbox}?page=${page}&size=20&unreadOnly=${unreadOnly}`, { signal });
}

export function markNotificationsRead(client: ApiClient, id: string | null) {
  const action = id === null ? 'read-all' : `${encodeURIComponent(id)}/read`;
  return client.request<void>(`${inbox}/${action}`, { method: 'POST' });
}

export function mergeNotificationPages(pages: readonly NotificationPage[]) {
  const announcements = new Map<string, Announcement>();
  for (const page of pages) {
    for (const entry of page.items) {
      if (!announcements.has(entry.id)) announcements.set(entry.id, entry);
    }
  }
  return [...announcements.values()];
}

export const notificationDestinations = {
  SYSTEM: APP_ROUTES.settings,
  STUDY_REMINDER: APP_ROUTES.tabs.learn,
  REWARD: { pathname: APP_ROUTES.progress, params: { view: 'rewards' } },
  PROMO: APP_ROUTES.plan,
} as const satisfies Record<NotificationCategory, Href>;

const WATCH_NOTIFICATION_ROUTE_RE = /^\/lessons\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\?mode=WATCH$/i;
const PERSONAL_PROGRESS_ROUTE_RE = /^\/lessons\/personal\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;

export function resolveNotificationDestination(item: Pick<Announcement, 'category' | 'actionRoute'>): Href {
  const rawRoute = typeof item.actionRoute === 'string' ? item.actionRoute.trim() : '';
  if (rawRoute) {
    const watchMatch = WATCH_NOTIFICATION_ROUTE_RE.exec(rawRoute);
    if (watchMatch?.[1]) {
      return {
        pathname: '/(app)/lessons/[lessonId]',
        params: { lessonId: watchMatch[1], autoMode: 'WATCH' },
      };
    }
    const progressMatch = PERSONAL_PROGRESS_ROUTE_RE.exec(rawRoute);
    if (progressMatch?.[1]) {
      return buildPersonalProgressRoute(progressMatch[1]);
    }
  }
  return notificationDestinations[item.category] ?? notificationDestinations.SYSTEM;
}
