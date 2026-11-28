import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApiClient } from './api-provider';
import { apiErrorFromRequestFailure, type ApiError } from './errors';

export type Resource<T> =
  | { status: 'loading' }
  | { status: 'error'; error?: ApiError }
  | { status: 'ready'; data: T; error?: ApiError };

export function useCoreResource<T>(path: string) {
  const client = useApiClient();
  const [resource, setResource] = useState<Resource<T>>({ status: 'loading' });
  const [version, setVersion] = useState(0);
  const readyDataRef = useRef<{ path: string; data: T } | null>(null);

  useEffect(() => {
    if (readyDataRef.current && readyDataRef.current.path !== path) {
      readyDataRef.current = null;
      setResource({ status: 'loading' });
    }
  }, [path]);

  useFocusEffect(
    useCallback(() => {
      const controller = new AbortController();
      const cached = readyDataRef.current?.path === path ? readyDataRef.current : null;

      if (!cached) {
        setResource({ status: 'loading' });
      }

      void client.request<T>(path, { signal: controller.signal }).then(
        (data) => {
          if (controller.signal.aborted) return;
          readyDataRef.current = { path, data };
          setResource({ status: 'ready', data });
        },
        (cause: unknown) => {
          if (controller.signal.aborted) return;
          const error = apiErrorFromRequestFailure(cause);
          if (cached) {
            setResource({ status: 'ready', data: cached.data, error });
          } else {
            setResource({ status: 'error', error });
          }
        },
      );
      return () => controller.abort();
    }, [client, path, version]),
  );

  const reload = useCallback(() => {
    setVersion((current) => current + 1);
  }, []);

  return { resource, reload };
}
