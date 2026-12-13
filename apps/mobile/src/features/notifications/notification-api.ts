import type { ApiClient } from '@/api/client';
import { APP_ROUTES } from '@/navigation/routes';

export type NotificationCategory = 'SYSTEM' | 'STUDY_REMINDER' | 'REWARD' | 'PROMO';

export type Announcement = {
  id: string;
  title: string;
  body: string;
  category: NotificationCategory;
  publishedAt: string | null;
  read: boolean;
  readAt: string | null;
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
} as const satisfies Record<NotificationCategory, import('expo-router').Href>;
