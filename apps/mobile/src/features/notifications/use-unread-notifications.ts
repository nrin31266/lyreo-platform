import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';

export const INBOX_FRESH_MS = 15_000;

export function useUnreadNotifications() {
  const client = useApiClient();
  const cache = useQueryClient();
  const queryKey = queryKeys.notifications.unreadCount();
  const focused = useIsFocused();
  // The layout, Home and Inbox share this query. Re-subscribing on focus lets
  // React Query refresh stale/invalidated counts without bypassing staleTime.
  return useQuery({
    subscribed: focused,
    queryKey,
    queryFn: async ({ signal }) => {
      const badge = cache.getQueryCache().find<{ unreadCount: number }>({ queryKey });
      const revision = badge?.state.dataUpdateCount;
      const { unreadCount } = await client.request<{ unreadCount: number }>('/api/v1/notifications?size=1', { signal });
      // A page-zero response can supply a newer count while the tab request is pending.
      if (!signal.aborted && badge?.state.data && badge.state.dataUpdateCount !== revision) return badge.state.data;
      return { unreadCount };
    },
    staleTime: INBOX_FRESH_MS,
  });
}
