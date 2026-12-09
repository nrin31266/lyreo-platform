import { useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Keyboard, View } from 'react-native';
import { BackButton } from '@/components/navigation/back-button';
import { EmptyState } from '@/components/states/empty-state';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { SearchInput } from '@/components/ui/search-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { APP_ROUTES, buildLexiconEntryRoute } from '@/navigation/routes';
import { spacing } from '@/theme';
import { isValidLexiconQuery } from './api';
import { LexiconAttribution } from './components/lexicon-attribution';
import { LexiconErrorState } from './components/lexicon-error-state';
import { LexiconSearchResultItem } from './components/lexicon-search-result-item';
import { useLexiconSearch } from './queries';
import type { LexiconSearchHit } from './types';

const resultKey = (hit: LexiconSearchHit) => hit.entryId;

export function LexiconSearchScreen({ initialQuery = '' }: { initialQuery?: string }) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const [input, setInput] = useState(initialQuery);
  useEffect(() => setInput(initialQuery), [initialQuery]);
  const query = input.trim();
  const result = useLexiconSearch(query);
  const valid = isValidLexiconQuery(query);
  const busy = valid && (result.waiting || result.isFetching);
  const hits = valid ? result.data?.results ?? [] : [];
  const openEntry = useCallback((hit: LexiconSearchHit) => {
    Keyboard.dismiss();
    router.push(buildLexiconEntryRoute({ entryId: hit.entryId }, { surface: query }));
  }, [query, router]);
  const renderItem = useCallback(({ item }: { item: LexiconSearchHit }) => <LexiconSearchResultItem hit={item} onPress={openEntry} />, [openEntry]);

  return (
    <Screen scroll={false} contentWidth="reading">
      <View className="gap-3 pb-4">
        <BackButton label={t('lexicon.backToVocabulary')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
        <ScreenHeader title={t('lexicon.title')} />
        <SearchInput accessibilityLabel={t('lexicon.searchLabel')} placeholder={t('lexicon.searchPlaceholder')} clearLabel={t('lexicon.clear')} value={input} onChangeText={setInput} loading={busy} maxLength={120} autoCorrect={false} spellCheck={false} onSubmitEditing={result.searchNow} />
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
          <View className="flex-row items-start gap-3 rounded-lg border border-border/70 bg-primary-subtle p-3.5">
            <View className="min-w-0 flex-1 gap-1.5">
              <Text variant="h2" className="text-primary-subtle-foreground">{t('lexicon.startTitle')}</Text>
              <Text className="text-primary-subtle-foreground">{t('lexicon.startDescription')}</Text>
            </View>
            <Mascot mood="searching" size="md" />
          </View>
        ) : !valid ? <AlertBanner tone="warning" message={t('lexicon.queryTooLong')} />
          : busy && !result.data ? (
            <View className="overflow-hidden rounded-lg border border-border/70 bg-surface" accessibilityLabel={t('lexicon.loading')} accessibilityRole="progressbar">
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
            <LexiconAttribution licenseText={result.data.licenseText} sourceMetadataJson={result.data.sourceMetadataJson} />
          </View>
        ) : null}
      />
    </Screen>
  );
}
