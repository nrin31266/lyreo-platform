import { useRouter } from 'expo-router';
import { BookOpen, Search } from 'lucide-react-native';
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
  const compact = query.length > 0;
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
    <Screen scroll={false}>
      <View className={compact ? 'gap-1 pb-3' : 'gap-4 pb-4'}>
        {compact ? (
          <View className="min-h-12 flex-row flex-wrap items-center justify-between gap-x-3">
            <BackButton label={t('lexicon.backToVocabulary')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
            <Text variant="h3" accessibilityRole="header">{t('lexicon.title')}</Text>
          </View>
        ) : <>
          <BackButton label={t('lexicon.backToVocabulary')} fallbackHref={APP_ROUTES.tabs.vocabulary} />
          <ScreenHeader title={t('lexicon.title')} eyebrow={t('lexicon.eyebrow')} description={t('lexicon.searchDescription')} action={<Icon icon={BookOpen} tone="primary" size={28} />} />
        </>}
        <SearchInput label={compact ? undefined : t('lexicon.searchLabel')} accessibilityLabel={t('lexicon.searchLabel')} placeholder={t('lexicon.searchPlaceholder')} clearLabel={t('lexicon.clear')} value={input} onChangeText={setInput} loading={busy} maxLength={120} autoCorrect={false} spellCheck={false} onSubmitEditing={result.searchNow} />
      </View>
      <FlatList
        data={hits}
        keyExtractor={resultKey}
        renderItem={renderItem}
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ gap: compact ? 8 : 10, paddingBottom: 16, flexGrow: 1 }}
        ListHeaderComponent={hits.length ? <Text variant="caption" className="pb-1 font-medium" accessibilityLiveRegion="polite">{t('lexicon.resultsFor', { query })}</Text> : null}
        ListEmptyComponent={!query ? (
          <View className="flex-1 items-center justify-center gap-4 py-8">
            <Mascot mood="searching" size="xl" />
            <View className="max-w-sm gap-2">
              <Text variant="h2" className="text-center">{t('lexicon.startTitle')}</Text>
              <Text className="text-center text-muted-foreground">{t('lexicon.startDescription')}</Text>
            </View>
          </View>
        ) : !valid ? <AlertBanner tone="warning" message={t('lexicon.queryTooLong')} />
          : busy && !result.data ? <View className="gap-2" accessibilityLabel={t('lexicon.loading')}><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></View>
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
