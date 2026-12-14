import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { ArrowUpLeft, Book, Clock, Search } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Keyboard, Pressable, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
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

function SearchShortcuts({ words, onSelect }: { words: readonly string[]; onSelect: (word: string) => void }) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {words.map(word => (
        <Pressable
          key={word}
          accessibilityRole="button"
          accessibilityLabel={word}
          onPress={() => onSelect(word)}
          className="min-h-10 max-w-full flex-row items-center gap-1.5 rounded-full border border-border/70 bg-muted/45 px-3 py-1.5 active:opacity-70"
        >
          <Icon icon={ArrowUpLeft} size={13} tone="primary" />
          <Text className="shrink text-sm font-medium text-foreground">{word}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const resultKey = (hit: LexiconSearchHit) => hit.entryId;

function mergeRecentQueries(prev: string[], term: string): string[] {
  const normalized = term.trim();
  if (!normalized) return prev;
  const lower = normalized.toLowerCase();
  return [normalized, ...prev.filter((item) => item.toLowerCase() !== lower)].slice(0, MAX_RECENT_SEARCHES);
}

export function LexiconSearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const router = useRouter();
  const gate = useOptionalLearnerGate();
  return <Screen scroll={false} contentWidth="reading">
    <LexiconSearchContent initialQuery={initialQuery} learnerId={gate?.status === 'ready' ? gate.me.id : undefined}
      onOpen={route => router.push(route)} />
  </Screen>;
}

// A portal is outside the learner provider. Supply the owner explicitly so a compact
// search reads exactly the same per-account recents as the full dictionary.
export function LexiconSearchContent({ initialQuery = '', learnerId, compact = false, onOpen }: {
  initialQuery?: string;
  learnerId: string | undefined;
  compact?: boolean;
  onOpen: (route: ReturnType<typeof buildLexiconEntryRoute>) => void;
}) {
  const { t } = useTranslation('mobile');
  const recentSearchesKey = learnerId ? `${RECENT_SEARCHES_KEY}:${encodeURIComponent(learnerId)}` : RECENT_SEARCHES_KEY;
  const [input, setInput] = useState(initialQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const changed = useRef(false);
  useEffect(() => setInput(initialQuery), [initialQuery]);

  useEffect(() => {
    let active = true;
    changed.current = false;
    setRecentSearches([]);
    void AsyncStorage.getItem(recentSearchesKey)
      .then((raw) => {
        if (!active || changed.current || !raw) return;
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
    // Selecting a result can immediately unmount a sheet. Persist before navigating,
    // outside React's state updater (which can be deferred or replayed).
    changed.current = true;
    const next = mergeRecentQueries(recentSearches, trimmed);
    setRecentSearches(next);
    void AsyncStorage.setItem(recentSearchesKey, JSON.stringify(next)).catch(() => undefined);
  }, [recentSearches, recentSearchesKey]);

  const clearRecent = useCallback(() => {
    changed.current = true;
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
    onOpen(buildLexiconEntryRoute({ entryId: hit.entryId }, { surface: query }));
  }, [onOpen, query, recordRecent]);
  const handleSubmit = useCallback(() => {
    recordRecent(query);
    result.searchNow();
  }, [query, recordRecent, result]);
  const renderItem = useCallback(({ item }: { item: LexiconSearchHit }) => <LexiconSearchResultItem hit={item} onPress={openEntry} />, [openEntry]);

  return (
    <View className="min-h-0 flex-1">
      <View className="gap-2 pb-3">
        {!compact ? <>
          <BackButton label={t('lexicon.backToVocabulary')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
          <ScreenHeader title={t('lexicon.title')} />
        </> : null}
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
        contentContainerStyle={{ paddingBottom: spacing.lg, flexGrow: 1 }}
        ListHeaderComponent={hits.length ? <Text variant="caption" className="pb-1 font-medium" accessibilityLiveRegion="polite">{t('lexicon.resultsFor', { query })}</Text> : null}
        ListEmptyComponent={!query ? (
          <View className="gap-3">
            {!compact ? <View className="flex-row items-center gap-3 rounded-xl border border-border/70 bg-surface p-3.5">
              <View className="min-w-0 flex-1 gap-1">
                <Text variant="h3" accessibilityRole="header">{t('lexicon.startTitle')}</Text>
                <Text className="text-sm text-muted-foreground">{t('lexicon.startDescription')}</Text>
              </View>
              <Mascot mood="searching" size="sm" />
            </View> : null}
            {recentSearches.length > 0 ? (
              <View className="gap-2.5 rounded-xl border border-border/70 bg-surface p-3.5">
                <View className="flex-row flex-wrap items-center justify-between gap-x-2">
                  <View className="flex-row items-center gap-1.5">
                    <Icon icon={Clock} size="inline" tone="muted" />
                    <Text accessibilityRole="header" className="shrink font-semibold">{t('lexicon.recentSearches')}</Text>
                  </View>
                  <Button variant="ghost" size="sm" className="min-h-9 px-2" onPress={clearRecent}>
                    {t('lexicon.clearRecent')}
                  </Button>
                </View>
                <SearchShortcuts words={recentSearches} onSelect={setInput} />
              </View>
            ) : null}
            <View className="gap-2.5 rounded-xl border border-border/70 bg-surface p-3.5">
              <View className="flex-row items-center gap-1.5">
                <Icon icon={Book} size="inline" tone="primary" />
                <Text accessibilityRole="header" className="shrink font-semibold">{t('lexicon.trySuggestions')}</Text>
              </View>
              <SearchShortcuts words={STARTER_SUGGESTIONS} onSelect={setInput} />
            </View>
          </View>
        ) : !valid ? <AlertBanner tone="warning" message={t('lexicon.queryTooLong')} />
          : busy && !result.data ? (
            <View className="pt-1" accessibilityLabel={t('lexicon.loading')} accessibilityRole="progressbar">
              {[0, 1, 2].map((idx) => (
                <View key={idx} className={`gap-1.5 py-3 ${idx < 2 ? 'border-b border-border/40' : ''}`}>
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
    </View>
  );
}
