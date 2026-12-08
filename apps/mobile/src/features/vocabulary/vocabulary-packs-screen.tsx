import { useState, useCallback } from 'react';
import { FlatList, ScrollView, View, useWindowDimensions } from 'react-native';
import { ArrowRight, ChevronRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { EmptyState } from '@/components/states/empty-state';
import { Screen } from '@/components/ui/screen';
import { ScreenHeader } from '@/components/ui/screen-header';
import { Text } from '@/components/ui/text';
import { AuthImage } from '@/media/auth-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LexiconEntryPoint } from '@/features/lexicon/components/lexicon-entry-point';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { PlanBadge, planLabelKey } from '@/features/entitlement/plan-badge';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { buildVocabularyPackRoute } from '@/navigation/routes';
import { cn } from '@/lib/utils';
import { layout, spacing } from '@/theme';
import { catalogColumns, screenGutter } from '@/theme/layout';
import { packTitle, protectedPackCover } from './study-presentation';
import { useVocabularyPacks } from './study-queries';
import type { StudyPack } from './study-types';
import { coreMediaUrl, StudyFailure, StudyLoading, VocabularyProgress } from './components/study-shared';

export function VocabularyPacksScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter(), query = useVocabularyPacks(), entitlements = useEntitlements(), insets = useSafeAreaInsets();
  const { fontScale, width } = useWindowDimensions();
  const contentWidth = Math.min(layout.catalogWidth, width - 2 * screenGutter(width) - insets.left - insets.right);
  const columns = width < layout.wideWidth ? 1 : catalogColumns(contentWidth, fontScale);
  const tileWidth = (contentWidth - (columns - 1) * spacing.control) / columns;
  const [lockedPack, setLockedPack] = useState<StudyPack | null>(null);
  const isPackLocked = useCallback((pack: StudyPack) => pack.locked || (pack.accessMode === 'FEATURE'
    && (entitlements.isLoading || entitlements.isError || !entitlements.getFeature(pack.requiredFeatureKey ?? 'vocabulary.plus-packs')?.granted)),
  [entitlements.getFeature, entitlements.isError, entitlements.isLoading]);
  const openPack = useCallback((pack: StudyPack) => {
    if (isPackLocked(pack)) setLockedPack(pack); else router.push(buildVocabularyPackRoute(pack.id));
  }, [isPackLocked, router]);
  const progressing = (query.data ?? []).filter(pack => pack.completedEntries > 0 && pack.completedEntries < pack.entryCount);
  const catalog = (query.data ?? []).filter(pack => !progressing.includes(pack));
  const progressingWidth = progressing.length === 1 ? contentWidth : Math.min(Math.max(tileWidth, 260), contentWidth);
  const packCard = (item: StudyPack, cardWidth: number, horizontal: boolean, inProgress = false) => {
    const title = packTitle(item, i18n.language);
    const plan = item.accessMode === 'FEATURE' ? 'PLUS' : 'FREE';
    const locked = isPackLocked(item);
    const completed = item.entryCount > 0 && item.completedEntries >= item.entryCount;

    return (
      <Card
        padding={inProgress || !horizontal ? 'sm' : 'none'}
        className={cn(
          'border-0',
          horizontal ? 'flex-row items-center gap-3' : 'gap-2',
          inProgress ? 'bg-primary-subtle' : horizontal && 'rounded-none bg-background py-2',
        )}
        style={{ width: cardWidth }}
        onPress={() => openPack(item)}
        accessibilityLabel={t('vocabularyStudy.a11y.pack', {
          title, access: t(planLabelKey[plan]), units: item.unitCount, entries: item.entryCount,
          state: t(locked ? 'vocabularyStudy.a11y.locked' : 'vocabularyStudy.a11y.available'),
          completed: item.completedEntries,
        })}
        accessibilityHint={t(locked ? 'vocabularyStudy.a11y.upgradeHint' : 'vocabularyStudy.a11y.packHint')}
      >
        <AuthImage
          uri={coreMediaUrl(protectedPackCover(item))}
          cacheKey={`vocabulary-cover:${item.id}:${item.coverImageId}`}
          locked={locked}
          fallbackVariant="cover"
          compactFallback
          contentFit="cover"
          accessibilityLabel={title}
          className="rounded-md"
          style={horizontal ? { width: inProgress ? 64 : 56, height: inProgress ? 64 : 56 } : { width: '100%', aspectRatio: 1.6 }}
        />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant={inProgress ? 'h3' : 'body'} className="font-semibold">{title}</Text>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="caption">{t('vocabularyStudy.packCounts', { units: item.unitCount, entries: item.entryCount })}</Text>
            <PlanBadge plan={plan} />
          </View>
          {inProgress ? <VocabularyProgress completed={item.completedEntries} total={item.entryCount} compact /> : null}
          {completed ? <Text variant="caption" className="font-medium text-success">{t('vocabularyStudy.completed')}</Text> : null}
        </View>
        {horizontal ? <Icon icon={inProgress ? ArrowRight : ChevronRight} tone={inProgress ? 'primary' : 'muted'} size="inline" /> : null}
      </Card>
    );
  };
  return <Screen scroll={false} edges={['top']} contentWidth="catalog">
    <FlatList key={columns} numColumns={columns} data={catalog} keyExtractor={item => item.id} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
      columnWrapperStyle={columns > 1 ? { gap: spacing.control } : undefined}
      contentContainerStyle={{ paddingBottom: spacing.lg, gap: columns > 1 ? spacing.control : spacing.xs, flexGrow: 1 }}
      ListHeaderComponent={<View className="gap-3 pb-1">
        <ScreenHeader title={t('tabs.vocabularyTitle')} />
        <LexiconEntryPoint compact />
        {progressing.length ? <View className="gap-2"><Text variant="h3" accessibilityRole="header">{t('vocabularyStudy.inProgressPacks')}</Text>
          {progressing.length === 1 ? packCard(progressing[0], progressingWidth, true, true) : (
            <ScrollView horizontal contentContainerStyle={{ gap: spacing.control }}>
              {progressing.map(item => <View key={item.id}>{packCard(item, progressingWidth, true, true)}</View>)}
            </ScrollView>
          )}
        </View> : null}
        <Text variant="h3" accessibilityRole="header">{t('vocabularyStudy.packs')}</Text>
        {query.error ? <StudyFailure error={query.error} onRetry={() => void query.refetch()} /> : null}
      </View>}
      ListEmptyComponent={query.isPending ? <StudyLoading /> : query.isError || progressing.length ? null : <EmptyState title={t('vocabularyStudy.emptyPacks')} message={t('vocabularyStudy.emptyPacksMessage')} />}
      renderItem={({ item }) => packCard(item, tileWidth, columns === 1)} />
    <UpgradePromptSheet open={lockedPack !== null} onClose={() => setLockedPack(null)} featureAccess={entitlements.getFeature(lockedPack?.requiredFeatureKey ?? 'vocabulary.plus-packs')} featureLabel={lockedPack ? packTitle(lockedPack, i18n.language) : undefined} />
  </Screen>;
}
