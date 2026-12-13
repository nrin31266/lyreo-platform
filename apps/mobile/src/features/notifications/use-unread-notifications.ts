import { useQuery } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';

export function useUnreadNotifications() {
  const client = useApiClient();
  const query = useQuery({
    queryKey: queryKeys.notifications.unreadCount(),
    queryFn: ({ signal }) => client.request<{ unreadCount: number }>('/api/v1/notifications?size=1', { signal }),
    staleTime: 15_000,
  });
  const { refetch } = query;
  useFocusEffect(useCallback(() => { void refetch({ cancelRefetch: false }); }, [refetch]));
  return query;
}
