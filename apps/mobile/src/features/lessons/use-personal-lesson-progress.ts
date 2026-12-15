import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import { getMobileEnv } from '@/config/env';
import {
  getPersonalLessonStatus,
  isPersonalPending,
  upsertPersonalEntryInLibrary,
  type PersonalLessonEntry,
  type PersonalLibrary,
} from './personal-api';

function parseSseFrames(chunk: string): { events: Array<{ event: string; data: string }>; rest: string } {
  const normalized = chunk.replace(/\r\n/g, '\n');
  const blocks = normalized.split('\n\n');
  const rest = blocks.pop() ?? '';
  const events: Array<{ event: string; data: string }> = [];
  for (const block of blocks) {
    let event = 'message';
    const dataLines: string[] = [];
    for (const line of block.split('\n')) {
      if (!line || line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join('\n') });
    }
  }
  return { events, rest };
}

export function usePersonalLessonProgress(lessonId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [sseConnected, setSseConnected] = useState(false);
  const lastSseAtRef = useRef(0);

  const query = useQuery({
    queryKey: queryKeys.lessons.personalStatus(lessonId),
    enabled: Boolean(lessonId),
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) => getPersonalLessonStatus(client, lessonId, signal),
    refetchInterval: (q) => {
      const entry = q.state.data;
      if (!entry || !isPersonalPending(entry)) return false;
      if (Date.now() - lastSseAtRef.current < 4500) return false;
      return 2000;
    },
  });

  const pending = query.data ? isPersonalPending(query.data) : true;

  useEffect(() => {
    if (!query.data) return;
    queryClient.setQueryData<PersonalLibrary>(
      queryKeys.lessons.personal(''),
      (existing) => upsertPersonalEntryInLibrary(existing, query.data),
    );
  }, [query.data, queryClient]);

  useEffect(() => {
    if (!lessonId || !pending) {
      setSseConnected(false);
      return;
    }
    if (typeof XMLHttpRequest === 'undefined' || !client.getAuthorizedHeaders) {
      return;
    }
    let cancelled = false;
    let xhr: XMLHttpRequest | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const applyUpdate = (next: PersonalLessonEntry) => {
      lastSseAtRef.current = Date.now();
      queryClient.setQueryData(queryKeys.lessons.personalStatus(lessonId), next);
      queryClient.setQueryData<PersonalLibrary>(
        queryKeys.lessons.personal(''),
        (existing) => upsertPersonalEntryInLibrary(existing, next),
      );
      if (!isPersonalPending(next)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.lessons.personalAll() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() });
      }
    };

    const connect = async () => {
      if (cancelled) return;
      try {
        const headers = await client.getAuthorizedHeaders!({ Accept: 'text/event-stream' });
        if (cancelled) return;
        const url = `${getMobileEnv().coreApiUrl}/api/v1/lessons/mine/${lessonId}/stream`;
        const request = new XMLHttpRequest();
        xhr = request;
        let processedLength = 0;
        let remainder = '';

        request.open('GET', url, true);
        for (const [key, value] of Object.entries(headers)) {
          request.setRequestHeader(key, value);
        }
        request.onreadystatechange = () => {
          if (cancelled) return;
          if (request.readyState >= 2 && request.status === 200) {
            setSseConnected(true);
          }
          if (request.readyState === 4) {
            setSseConnected(false);
            if (!cancelled && request.status !== 404) {
              reconnectTimer = setTimeout(() => void connect(), 2500);
            }
          }
        };
        request.onprogress = () => {
          if (cancelled || request.status !== 200) return;
          const responseText = request.responseText ?? '';
          const delta = responseText.slice(processedLength);
          processedLength = responseText.length;
          if (!delta) return;
          const parsed = parseSseFrames(remainder + delta);
          remainder = parsed.rest;
          for (const frame of parsed.events) {
            if (frame.event !== 'lesson-progress') continue;
            try {
              const payload = JSON.parse(frame.data) as PersonalLessonEntry;
              if (payload?.id) applyUpdate(payload);
            } catch {
              // Ignore malformed SSE payload; polling remains active as backup.
            }
          }
        };
        request.onerror = () => {
          if (cancelled) return;
          setSseConnected(false);
          reconnectTimer = setTimeout(() => void connect(), 3000);
        };
        request.send();
      } catch {
        setSseConnected(false);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      setSseConnected(false);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      xhr?.abort();
    };
  }, [client, lessonId, pending, queryClient]);

  return {
    entry: query.data,
    isLoading: query.isPending,
    isError: query.isError,
    isLive: sseConnected && pending,
    refetch: query.refetch,
  };
}
