import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { BookOpen, Clock, Search } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Keyboard, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { APP_ROUTES, buildLexiconEntryRoute } from '@/navigation/routes';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { spacing } from '@/theme';
import { isValidLexiconQuery } from './api';
import { LexiconErrorState } from './components/lexicon-error-state';
import { LexiconSearchResultItem } from './components/lexicon-search-result-item';
import { useLexiconSearch } from './queries';
import type { LexiconSearchHit } from './types';

const RECENT_SEARCHES_KEY = 'lyreo:lexicon:recent-searches';
const MAX_RECENT_SEARCHES = 8;
const STARTER_SUGGESTIONS = ['quarterly', 'itinerary', 'reimburse', 'schedule'] as const;

const resultKey = (hit: LexiconSearchHit) => hit.entryId;

function mergeRecentQueries(prev: string[], term: string): string[] {
  const normalized = term.trim();
  if (!normalized) return prev;
  const lower = normalized.toLowerCase();
  return [normalized, ...prev.filter((item) => item.toLowerCase() !== lower)].slice(0, MAX_RECENT_SEARCHES);
}

export function LexiconSearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  const recentSearchesKey =
    gate?.status === 'ready'
      ? `${RECENT_SEARCHES_KEY}:${encodeURIComponent(gate.me.id)}`
      : RECENT_SEARCHES_KEY;
  const [input, setInput] = useState(initialQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  useEffect(() => setInput(initialQuery), [initialQuery]);

  useEffect(() => {
    let active = true;
    setRecentSearches([]);
    void AsyncStorage.getItem(recentSearchesKey)
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentSearches(parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).slice(0, MAX_RECENT_SEARCHES));
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [recentSearchesKey]);

  const recordRecent = useCallback((term: string) => {
    const trimmed = term.trim();
    if (!trimmed || !isValidLexiconQuery(trimmed)) return;
    setRecentSearches((prev) => {
      const next = mergeRecentQueries(prev, trimmed);
      void AsyncStorage.setItem(recentSearchesKey, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, [recentSearchesKey]);

  const clearRecent = useCallback(() => {
    setRecentSearches([]);
    void AsyncStorage.removeItem(recentSearchesKey).catch(() => undefined);
  }, [recentSearchesKey]);

  const query = input.trim();
  const result = useLexiconSearch(query);
  const valid = isValidLexiconQuery(query);
  const busy = valid && (result.waiting || result.isFetching);
  const hits = valid ? result.data?.results ?? [] : [];
  const openEntry = useCallback((hit: LexiconSearchHit) => {
    Keyboard.dismiss();
    recordRecent(query || hit.headword);
    router.push(buildLexiconEntryRoute({ entryId: hit.entryId }, { surface: query }));
  }, [query, recordRecent, router]);
  const handleSubmit = useCallback(() => {
    recordRecent(query);
    result.searchNow();
  }, [query, recordRecent, result]);
  const renderItem = useCallback(({ item }: { item: LexiconSearchHit }) => <LexiconSearchResultItem hit={item} onPress={openEntry} />, [openEntry]);

  return (
    <Screen scroll={false} contentWidth="reading">
      <View className="gap-3 pb-4">
        <BackButton label={t('lexicon.backToVocabulary')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
        <ScreenHeader title={t('lexicon.title')} />
        <SearchInput accessibilityLabel={t('lexicon.searchLabel')} placeholder={t('lexicon.searchPlaceholder')} clearLabel={t('lexicon.clear')} value={input} onChangeText={setInput} loading={busy} maxLength={120} autoCorrect={false} spellCheck={false} onSubmitEditing={handleSubmit} />
      </View>
      <FlatList
        data={hits}
        keyExtractor={resultKey}
        renderItem={renderItem}
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: spacing.sm, paddingBottom: spacing.lg, flexGrow: 1 }}
        ListHeaderComponent={hits.length ? <Text variant="caption" className="pb-1 font-medium" accessibilityLiveRegion="polite">{t('lexicon.resultsFor', { query })}</Text> : null}
        ListEmptyComponent={!query ? (
          <View className="gap-4">
            <View className="flex-row items-center gap-3 rounded-xl border border-primary/20 bg-primary-subtle/70 p-4">
              <View className="min-w-0 flex-1 gap-1.5">
                <Text variant="h2" className="text-primary-subtle-foreground">{t('lexicon.startTitle')}</Text>
                <Text className="leading-5 text-primary-subtle-foreground/85">{t('lexicon.startDescription')}</Text>
              </View>
              <Mascot mood="searching" size="md" />
            </View>
            {recentSearches.length > 0 ? (
              <View className="gap-2 rounded-xl border border-border/70 bg-surface p-3.5">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <Icon icon={Clock} size="inline" tone="muted" accessible={false} />
                    <Text variant="subtitle" className="text-foreground">{t('lexicon.recentSearches')}</Text>
                  </View>
                  <Button variant="ghost" size="xs" onPress={clearRecent}>{t('lexicon.clearRecent')}</Button>
                </View>
                <View className="flex-row flex-wrap gap-2">
                  {recentSearches.map((term) => (
                    <Chip key={term} label={term} onPress={() => setInput(term)} />
                  ))}
                </View>
              </View>
            ) : null}
            <View className="gap-2 rounded-xl border border-border/70 bg-surface p-3.5">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={BookOpen} size="inline" tone="primary" accessible={false} />
                <Text variant="subtitle" className="text-foreground">{t('lexicon.trySuggestions')}</Text>
              </View>
              <View className="flex-row flex-wrap gap-2">
                {STARTER_SUGGESTIONS.map((word) => (
                  <Chip key={word} label={word} onPress={() => setInput(word)} />
                ))}
              </View>
            </View>
          </View>
        ) : !valid ? <AlertBanner tone="warning" message={t('lexicon.queryTooLong')} />
          : busy && !result.data ? (
            <View className="overflow-hidden rounded-xl border border-border/70 bg-surface" accessibilityLabel={t('lexicon.loading')} accessibilityRole="progressbar">
              {[0, 1, 2].map((idx) => (
                <View key={idx} className={`gap-1.5 px-3.5 py-2.5 ${idx < 2 ? 'border-b border-border/40' : ''}`}>
                  <Skeleton className="h-4 w-2/5 rounded-sm" />
                  <Skeleton className="h-3 w-4/5 rounded-sm" />
                </View>
              ))}
            </View>
          )
            : result.isError ? <LexiconErrorState error={result.error} onRetry={() => void result.refetch()} />
              : <EmptyState title={t('lexicon.noResultsTitle')} message={t('lexicon.noResultsDescription', { query })} icon={<Icon icon={Search} tone="primary" />} />}
        ListFooterComponent={result.data && valid && !result.waiting ? (
          <View className="gap-4 pt-4">
            {result.isError && hits.length ? <LexiconErrorState error={result.error} onRetry={() => void result.refetch()} /> : null}
            {result.data.hasMore ? <AlertBanner message={t('lexicon.refineSearch')} /> : null}
          </View>
        ) : null}
      />
    </Screen>
  );
}
