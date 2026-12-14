import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

const readOnline = () => onlineManager.isOnline();

// Reuse the app's NetInfo listener, including while cached queries are still fresh.
export function useQueryOnline() {
  return useSyncExternalStore(onlineManager.subscribe, readOnline, readOnline);
}
