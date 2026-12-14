import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useApiClient } from '@/api/api-provider';
import { queryKeys } from '@/api/query-keys';
import type { LexiconEntryTarget } from '@/navigation/routes';
import { getLexiconEntry, isValidLexiconQuery, searchLexicon } from './api';

export function useLexiconSearch(rawQuery: string) {
  const client = useApiClient();
  const query = rawQuery.trim();
  const [settledQuery, setSettledQuery] = useState(query);
  useEffect(() => {
    const timer = setTimeout(() => setSettledQuery(query), 300);
    return () => clearTimeout(timer);
  }, [query]);
  const waiting = query !== settledQuery;
  const result = useQuery({
    // Change the key immediately to cancel the old request; debounce only the next fetch.
    queryKey: queryKeys.lexicon.search(query),
    enabled: !waiting && isValidLexiconQuery(query),
    placeholderData: query ? keepPreviousData : undefined,
    queryFn: ({ signal }) => searchLexicon(client, query, signal),
  });
  return { ...result, waiting, searchNow: () => setSettledQuery(query) };
}

export function useLexiconEntry(target: LexiconEntryTarget | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: target?.entryId
      ? queryKeys.lexicon.entry(target.entryId)
      : queryKeys.lexicon.byHeadword(target?.headwordId ?? ''),
    enabled: target !== null,
    queryFn: ({ signal }) => {
      if (!target) throw new Error('Lexicon entry target is required');
      return getLexiconEntry(client, target, signal);
    },
  });
}
