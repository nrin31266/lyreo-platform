import { useState, useCallback, useEffect, useMemo } from 'react';
import { FlatList, View, useWindowDimensions } from 'react-native';
import { ChevronRight, Layers } from 'lucide-react-native';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { Screen } from '@/components/ui/screen';
import { SectionHeader } from '@/components/ui/section-header';
import { Text } from '@/components/ui/text';
import { UnderlineTabs } from '@/components/ui/underline-tabs';
import { EmptyState } from '@/components/states/empty-state';
import { AuthImage } from '@/media/auth-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { PlanBadge, planLabelKey } from '@/features/entitlement/plan-badge';
import { useEntitlements } from '@/features/entitlement/use-entitlements';
import { buildVocabularyDueRoute, buildVocabularyPackRoute } from '@/navigation/routes';
import { cn } from '@/lib/utils';
import { layout, spacing } from '@/theme';
import { catalogColumns, screenGutter } from '@/theme/layout';
import { ScrollView } from 'react-native';
import { useVocabularyDueSummary } from './collections-queries';
import { packTitle, protectedPackCover } from './study-presentation';
import { useVocabularyPacks } from './study-queries';
import type { StudyPack } from './study-types';
import { PersonalNotebookPanel } from './components/personal-notebook-panel';
import { PracticeResumeBanner } from './components/practice-resume-banner';
import { StudyFailure, StudyLoading, VocabularyProgress, coreMediaUrl } from './components/study-shared';

type VocabularyHubTab = 'catalog' | 'notebook';

type PackListEntry =
  | { kind: 'section'; key: string; title: string }
  | { kind: 'item'; key: string; item: StudyPack; inProgress: boolean; isFirst: boolean; isLast: boolean };

function toGroupedPacks(packs: StudyPack[], inProgress: boolean): PackListEntry[] {
  return packs.map((item, idx) => ({
    kind: 'item',
    key: item.id,
    item,
    inProgress,
    isFirst: idx === 0,
    isLast: idx === packs.length - 1,
  }));
}

export function VocabularyPacksScreen() {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter(), query = useVocabularyPacks(), entitlements = useEntitlements(), insets = useSafeAreaInsets();
  const dueSummary = useVocabularyDueSummary();
  const { view } = useLocalSearchParams<{ view?: string | string[] }>();
  const focused = useIsFocused();
  const openNotebook = focused && view === 'notebook';
  const [tab, setTab] = useState<VocabularyHubTab>(openNotebook ? 'notebook' : 'catalog');
  const [notebookMounted, setNotebookMounted] = useState(openNotebook);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const { fontScale, width } = useWindowDimensions();
  const contentWidth = Math.min(layout.catalogWidth, width - 2 * screenGutter(width) - insets.left - insets.right);
  const columns = width < layout.wideWidth ? 1 : catalogColumns(contentWidth, fontScale);
  const tileWidth = (contentWidth - (columns - 1) * spacing.control) / columns;
  const [lockedPack, setLockedPack] = useState<StudyPack | null>(null);

  const totalDue = typeof dueSummary.data?.total === 'number' ? dueSummary.data.total : 0;

  const handleTabChange = useCallback((nextTab: VocabularyHubTab) => {
    if (nextTab === 'notebook') setNotebookMounted(true);
    setTab(nextTab);
  }, []);

  useEffect(() => {
    if (!openNotebook) return;
    handleTabChange('notebook');
    // Treat Home's shortcut as a one-shot intent, not a permanent tab preference.
    router.setParams({ view: undefined });
  }, [handleTabChange, openNotebook, router]);

  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([query.refetch(), dueSummary.refetch()]);
    } finally {
      setManualRefreshing(false);
    }
  }, [dueSummary, query]);

  const isPackLocked = useCallback((pack: StudyPack) => pack.locked || (pack.accessMode === 'FEATURE'
    && (entitlements.isLoading || entitlements.isError || !entitlements.getFeature(pack.requiredFeatureKey ?? 'vocabulary.plus-packs')?.granted)),
  [entitlements.getFeature, entitlements.isError, entitlements.isLoading]);
  const openPack = useCallback((pack: StudyPack) => {
    if (isPackLocked(pack)) setLockedPack(pack); else router.push(buildVocabularyPackRoute(pack.id));
  }, [isPackLocked, router]);

  const rawPacks = Array.isArray(query.data) ? query.data : [];
  const progressing = useMemo(
    () => rawPacks.filter(pack => pack.completedEntries > 0 && pack.completedEntries < pack.entryCount),
    [rawPacks],
  );
  const catalog = useMemo(
    () => rawPacks.filter(pack => !(pack.completedEntries > 0 && pack.completedEntries < pack.entryCount)),
    [rawPacks],
  );

  const sectionedEntries = useMemo<PackListEntry[]>(() => {
    if (columns > 1) {
      return toGroupedPacks(rawPacks, false);
    }
    const entries: PackListEntry[] = [];
    if (progressing.length > 0) {
      entries.push({ kind: 'section', key: 'sec-progressing', title: t('vocabularyStudy.inProgressPacks') });
      entries.push(...toGroupedPacks(progressing, true));
    }
    if (catalog.length > 0) {
      entries.push({ kind: 'section', key: 'sec-catalog', title: t('vocabularyStudy.packs') });
      entries.push(...toGroupedPacks(catalog, false));
    }
    return entries;
  }, [catalog, columns, progressing, rawPacks, t]);

  const renderPackContent = useCallback((item: StudyPack, horizontal: boolean, inProgress = false) => {
    const title = packTitle(item, i18n.language);
    const plan = item.accessMode === 'FEATURE' ? 'PLUS' : 'FREE';
    const locked = isPackLocked(item);
    const completed = item.entryCount > 0 && item.completedEntries >= item.entryCount;

    return (
      <>
        <AuthImage
          uri={coreMediaUrl(protectedPackCover(item))}
          cacheKey={`vocabulary-cover:${item.id}:${item.coverImageId}`}
          locked={locked}
          fallbackVariant="cover"
          compactFallback
          contentFit="cover"
          accessibilityLabel={title}
          className="rounded-md"
          style={horizontal ? { width: 52, height: 52 } : { width: '100%', aspectRatio: 1.65 }}
        />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="body" className="font-semibold text-foreground">{title}</Text>
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="caption" className="text-muted-foreground">
              {t('vocabularyStudy.packCounts', { units: item.unitCount, entries: item.entryCount })}
            </Text>
            <PlanBadge plan={plan} locked={locked} />
          </View>
          {inProgress ? <VocabularyProgress completed={item.completedEntries} total={item.entryCount} compact /> : null}
          {completed ? <Text variant="caption" className="font-semibold text-success">{t('vocabularyStudy.completed')}</Text> : null}
        </View>
        {horizontal ? <Icon icon={ChevronRight} tone={inProgress ? 'primary' : 'muted'} size="inline" /> : null}
      </>
    );
  }, [i18n.language, isPackLocked, t]);

  const packA11yProps = useCallback((item: StudyPack) => {
    const title = packTitle(item, i18n.language);
    const plan = item.accessMode === 'FEATURE' ? 'PLUS' : 'FREE';
    const locked = isPackLocked(item);
    return {
      accessibilityLabel: t('vocabularyStudy.a11y.pack', {
        title, access: t(planLabelKey[plan]), units: item.unitCount, entries: item.entryCount,
        state: t(locked ? 'vocabularyStudy.a11y.locked' : 'vocabularyStudy.a11y.available'),
        completed: item.completedEntries,
      }),
      accessibilityHint: t(locked ? 'vocabularyStudy.a11y.upgradeHint' : 'vocabularyStudy.a11y.packHint'),
    };
  }, [i18n.language, isPackLocked, t]);

  const { isPending: packsPending, isError: packsError, error: packsFailure, refetch: refetchPacks } = query;
  const listHeader = useMemo(() => (
    <View className="gap-2.5 pb-1.5">
      {!packsPending ? (
        <>
          <PracticeResumeBanner />
          {totalDue > 0 ? (
            <AnimatedPressable
              accessibilityRole="button"
              className="flex-row items-center gap-2.5 rounded-lg border border-border/70 bg-primary-subtle px-3 py-2.5"
              onPress={() => router.push(buildVocabularyDueRoute())}
            >
              <View className="h-9 w-9 items-center justify-center rounded-md bg-surface">
                <Icon icon={Layers} size="inline" tone="primary" />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="font-semibold text-foreground" numberOfLines={1}>
                  {t('vocabularyHub.dueReminderTitle', { count: totalDue })}
                </Text>
                <Text variant="caption" className="text-muted-foreground" numberOfLines={1}>
                  {t('vocabularyHub.dueReminderSubtitle')}
                </Text>
              </View>
              <Button
                size="sm"
                onPress={() => router.push(buildVocabularyDueRoute())}
              >
                {t('vocabularyHub.dueReminderCta')}
              </Button>
            </AnimatedPressable>
          ) : null}
        </>
      ) : null}
      {packsError ? <StudyFailure error={packsFailure} onRetry={() => void refetchPacks()} /> : null}
    </View>
  ), [packsError, packsFailure, packsPending, refetchPacks, router, t, totalDue]);

  const tabOptions = useMemo(() => [
    { value: 'catalog' as const, label: t('vocabularyHub.catalogTab') },
    {
      value: 'notebook' as const,
      label: t('vocabularyHub.notebookTab'),
      badge: totalDue > 0 ? totalDue : null,
    },
  ], [t, totalDue]);
  const keyExtractor = useCallback((entry: PackListEntry) => entry.key, []);
  const catalogContentStyle = useMemo(
    () => ({ paddingBottom: spacing.lg, gap: columns > 1 ? spacing.control : 0, flexGrow: 1 }),
    [columns],
  );
  const renderEntry = useCallback(({ item: entry }: { item: PackListEntry }) => {
    if (entry.kind === 'section') {
      return (
        <View className="pb-1.5 pt-2.5">
          <SectionHeader title={entry.title} />
        </View>
      );
    }
    const pack = entry.item;
    const isGridInProgress = pack.completedEntries > 0 && pack.completedEntries < pack.entryCount;
    if (columns > 1) {
      return (
        <Card
          padding="sm"
          className={cn(
            'gap-2 rounded-lg border',
            isGridInProgress ? 'border-border bg-primary-subtle' : 'border-border/70 bg-surface',
          )}
          style={{ width: tileWidth }}
          onPress={() => openPack(pack)}
          {...packA11yProps(pack)}
        >
          {renderPackContent(pack, false, isGridInProgress)}
        </Card>
      );
    }
    return (
      <AnimatedPressable
        accessibilityRole="button"
        onPress={() => openPack(pack)}
        className={cn(
          'min-h-[68px] flex-row items-center gap-3 border-x border-border/70 bg-surface px-3.5 py-2.5',
          entry.isFirst && 'rounded-t-lg border-t',
          entry.isLast && 'mb-2 rounded-b-lg border-b',
          !entry.isLast && 'border-b border-border/40',
        )}
        {...packA11yProps(pack)}
      >
        {renderPackContent(pack, true, entry.inProgress)}
      </AnimatedPressable>
    );
  }, [columns, openPack, packA11yProps, renderPackContent, tileWidth]);

  return (
    <Screen scroll={false} edges={['top']} contentWidth="catalog">
      <View className="gap-1.5 pb-1.5">
        <Text variant="h1" accessibilityRole="header">{t('tabs.vocabularyTitle')}</Text>
        <UnderlineTabs
          value={tab}
          onValueChange={handleTabChange}
          accessibilityLabel={t('tabs.vocabularyTitle')}
          options={tabOptions}
        />
      </View>

      {notebookMounted ? (
        <ScrollView
          style={{ display: tab === 'notebook' ? 'flex' : 'none', flex: 1 }}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: spacing.lg }}
        >
          <PersonalNotebookPanel />
        </ScrollView>
      ) : null}

      <FlatList
        key={columns}
        style={{ display: tab === 'catalog' ? 'flex' : 'none', flex: 1 }}
        showsVerticalScrollIndicator={false}
        numColumns={columns}
        data={sectionedEntries}
        keyExtractor={keyExtractor}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        columnWrapperStyle={columns > 1 ? { gap: spacing.control } : undefined}
        contentContainerStyle={catalogContentStyle}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          query.isPending
            ? <StudyLoading variant="list" />
            : query.isError
              ? null
              : <EmptyState title={t('vocabularyStudy.emptyPacks')} message={t('vocabularyStudy.emptyPacksMessage')} />
        }
        renderItem={renderEntry}
      />

      <UpgradePromptSheet
        open={lockedPack !== null}
        onClose={() => setLockedPack(null)}
        featureAccess={entitlements.getFeature(lockedPack?.requiredFeatureKey ?? 'vocabulary.plus-packs')}
        featureLabel={lockedPack ? packTitle(lockedPack, i18n.language) : undefined}
      />
    </Screen>
  );
}
