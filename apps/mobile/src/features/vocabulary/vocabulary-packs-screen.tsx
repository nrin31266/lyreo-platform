import { useState, useCallback } from 'react';
import { FlatList, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/states/empty-state';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { AuthImage } from '@/media/auth-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LexiconEntryPoint } from '@/features/lexicon/components/lexicon-entry-point';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { buildVocabularyPackRoute } from '@/navigation/routes';
import { packTitle, protectedPackCover } from './study-presentation';
import { useVocabularyPacks } from './study-queries';
import type { StudyPack } from './study-types';
import { coreMediaUrl, StudyFailure, StudyLoading, StudyProgress } from './components/study-shared';

export function VocabularyPacksScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter(), query = useVocabularyPacks(), entitlements = useEntitlements(), insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const columns = fontScale >= 1.3 ? 1 : 2;
  const [lockedPack, setLockedPack] = useState<StudyPack | null>(null);
  const isPackLocked = useCallback((pack: StudyPack) => pack.locked || (pack.accessMode === 'FEATURE'
    && (entitlements.isLoading || entitlements.isError || !entitlements.getFeature(pack.requiredFeatureKey ?? 'vocabulary.plus-packs')?.granted)),
  [entitlements.getFeature, entitlements.isError, entitlements.isLoading]);
  const openPack = useCallback((pack: StudyPack) => {
    if (isPackLocked(pack)) setLockedPack(pack); else router.push(buildVocabularyPackRoute(pack.id));
  }, [isPackLocked, router]);
  const progressing = (query.data ?? []).filter(pack => pack.completedEntries > 0 && pack.completedEntries < pack.entryCount);
  const catalog = (query.data ?? []).filter(pack => !progressing.includes(pack));
  const packCard = (item: StudyPack, horizontal = false) => <Card padding="sm" className={horizontal ? 'flex-row items-center gap-3' : 'flex-1 gap-2'} style={horizontal ? { width: progressing.length === 1 || fontScale >= 1.3 ? width - 32 : Math.min(280, width - 32) } : columns > 1 ? { maxWidth: '48.2%' } : undefined}
    onPress={() => openPack(item)} accessibilityLabel={t('vocabularyStudy.a11y.pack', {
      title: packTitle(item, i18n.language), access: t(item.accessMode === 'FEATURE' ? 'vocabularyStudy.plus' : 'vocabularyStudy.free'),
      state: t(isPackLocked(item) ? 'vocabularyStudy.a11y.locked' : 'vocabularyStudy.a11y.available'), units: item.unitCount, entries: item.entryCount, completed: item.completedEntries,
    })} accessibilityHint={t(isPackLocked(item) ? 'vocabularyStudy.a11y.upgradeHint' : 'vocabularyStudy.a11y.packHint')}>
    <AuthImage uri={coreMediaUrl(protectedPackCover(item))} cacheKey={`vocabulary-cover:${item.id}:${item.coverImageId}`} locked={isPackLocked(item)} fallbackVariant="cover" compactFallback contentFit="cover"
      accessibilityLabel={packTitle(item, i18n.language)} className="rounded-lg" style={{ width: horizontal ? 72 : '100%', height: horizontal ? 88 : 96 }} />
    <View className="min-w-0 flex-1 gap-2">
    <Text variant="h3">{packTitle(item, i18n.language)}</Text>
    <View className="flex-row flex-wrap items-center gap-2"><Badge label={t(item.accessMode === 'FEATURE' ? 'vocabularyStudy.plus' : 'vocabularyStudy.free')} tone={item.accessMode === 'FEATURE' ? 'accent' : 'outline'} />
      <Text variant="caption">{t('vocabularyStudy.packCounts', { units: item.unitCount, entries: item.entryCount })}</Text></View>
    <StudyProgress completed={item.completedEntries} total={item.entryCount} />
    </View>
  </Card>;
  return <Screen scroll={false} edges={['top']} padded={false}>
    <FlatList key={columns} numColumns={columns} data={catalog} keyExtractor={item => item.id} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
      columnWrapperStyle={columns > 1 ? { gap: 12 } : undefined}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 20, gap: 12, flexGrow: 1 }}
      ListHeaderComponent={<View className="gap-3 pb-1">
        <Text variant="h1" accessibilityRole="header">{t('tabs.vocabularyTitle')}</Text><LexiconEntryPoint compact />
        {progressing.length ? <View className="gap-2"><Text variant="h2" accessibilityRole="header">{t('vocabularyStudy.inProgressPacks')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 4 }}>{progressing.map(item => <View key={item.id}>{packCard(item, true)}</View>)}</ScrollView>
        </View> : null}
        <Text variant="h2" accessibilityRole="header">{t('vocabularyStudy.packs')}</Text>
        {query.error ? <StudyFailure error={query.error} onRetry={() => void query.refetch()} /> : null}
      </View>}
      ListEmptyComponent={query.isPending ? <StudyLoading /> : query.isError || progressing.length ? null : <EmptyState title={t('vocabularyStudy.emptyPacks')} message={t('vocabularyStudy.emptyPacksMessage')} />}
      renderItem={({ item }) => packCard(item)} />
    <UpgradePromptSheet open={lockedPack !== null} onClose={() => setLockedPack(null)} featureAccess={entitlements.getFeature(lockedPack?.requiredFeatureKey ?? 'vocabulary.plus-packs')} featureLabel={lockedPack ? packTitle(lockedPack, i18n.language) : undefined} />
  </Screen>;
}
