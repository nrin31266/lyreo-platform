import { useState, useCallback } from 'react';
import { FlatList, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/states/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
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
  const [lockedPack, setLockedPack] = useState<StudyPack | null>(null);
  const isPackLocked = useCallback((pack: StudyPack) => pack.locked || (pack.accessMode === 'FEATURE'
    && (entitlements.isLoading || entitlements.isError || !entitlements.getFeature(pack.requiredFeatureKey ?? 'vocabulary.plus-packs')?.granted)),
  [entitlements.getFeature, entitlements.isError, entitlements.isLoading]);
  const openPack = useCallback((pack: StudyPack) => {
    if (isPackLocked(pack)) setLockedPack(pack); else router.push(buildVocabularyPackRoute(pack.id));
  }, [isPackLocked, router]);
  return <Screen scroll={false} edges={['top']} padded={false}>
    <FlatList data={query.data ?? []} keyExtractor={item => item.id} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
      contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: insets.bottom + 20, gap: 12, flexGrow: 1 }}
      ListHeaderComponent={<View className="gap-3 pb-1"><ScreenHeader title={t('tabs.vocabularyTitle')} /><LexiconEntryPoint /><Text variant="h2" accessibilityRole="header">{t('vocabularyStudy.packs')}</Text><Text variant="caption">{t('vocabularyStudy.packIntro')}</Text>{query.error ? <StudyFailure error={query.error} onRetry={() => void query.refetch()} /> : null}</View>}
      ListEmptyComponent={query.isPending ? <StudyLoading /> : query.isError ? null : <EmptyState title={t('vocabularyStudy.emptyPacks')} message={t('vocabularyStudy.emptyPacksMessage')} />}
      renderItem={({ item }) => <Card padding="sm" onPress={() => openPack(item)} accessibilityLabel={t('vocabularyStudy.a11y.pack', {
        title: packTitle(item, i18n.language), access: t(item.accessMode === 'FEATURE' ? 'vocabularyStudy.plus' : 'vocabularyStudy.free'),
        state: t(isPackLocked(item) ? 'vocabularyStudy.a11y.locked' : 'vocabularyStudy.a11y.available'), units: item.unitCount, entries: item.entryCount, completed: item.completedEntries,
      })} accessibilityHint={t(isPackLocked(item) ? 'vocabularyStudy.a11y.upgradeHint' : 'vocabularyStudy.a11y.packHint')}>
        <View className="flex-row gap-3">
          <AuthImage uri={coreMediaUrl(protectedPackCover(item))} cacheKey={`vocabulary-cover:${item.id}:${item.coverImageId}`} locked={isPackLocked(item)} fallbackVariant="cover" compactFallback contentFit="contain" accessibilityLabel={packTitle(item, i18n.language)} style={{ width: 84, height: 84 }} />
          <View className="min-w-0 flex-1 gap-1.5"><View className="flex-row flex-wrap items-start justify-between gap-1"><Text variant="h3" className="flex-1">{packTitle(item, i18n.language)}</Text><Badge label={t(item.accessMode === 'FEATURE' ? 'vocabularyStudy.plus' : 'vocabularyStudy.free')} tone={item.accessMode === 'FEATURE' ? 'accent' : 'outline'} /></View>
            <Text variant="caption">{t('vocabularyStudy.packCounts', { units: item.unitCount, entries: item.entryCount })}</Text><StudyProgress completed={item.completedEntries} total={item.entryCount} />
          </View>
        </View>
      </Card>} />
    <UpgradePromptSheet open={lockedPack !== null} onClose={() => setLockedPack(null)} featureAccess={entitlements.getFeature(lockedPack?.requiredFeatureKey ?? 'vocabulary.plus-packs')} featureLabel={lockedPack ? packTitle(lockedPack, i18n.language) : undefined} />
  </Screen>;
}
