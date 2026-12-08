import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { CefrBadge } from '@/components/study/study-badges';
import { Text } from '@/components/ui/text';
import { EmptyState } from '@/components/states/empty-state';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { buildVocabularyUnitRoute } from '@/navigation/routes';
import { useVocabularyPack } from './study-queries';
import { packTitle, protectedPackCover, unitLevelBadge } from './study-presentation';
import { useStudyAccess } from './use-study-access';
import { PracticeModeStrip } from './components/practice-mode-strip';
import { PracticeResumeBanner } from './components/practice-resume-banner';
import {
  coreMediaUrl,
  StudyAccessBlocked,
  StudyFailure,
  StudyFrame,
  StudyLoading,
  VocabularyProgress,
} from './components/study-shared';

export function VocabularyPackScreen({ packId }: { packId: string | null }) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter(), query = useVocabularyPack(packId), insets = useSafeAreaInsets();
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setManualRefreshing(false);
    }
  }, [query]);
  const access = useStudyAccess(query.data?.pack);
  if (!packId || query.isError) return <StudyFrame><StudyFailure invalid={!packId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading variant="pack" /></StudyFrame>;
  const { pack, units, modeAvailability } = query.data;
  const safeUnits = Array.isArray(units) ? units : [];

  return (
    <StudyFrame>
      <FlatList
        data={safeUnits}
        keyExtractor={unit => unit.id}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            <View className="gap-2.5 rounded-[20px] border border-border/50 bg-surface p-3.5">
              <View className="flex-row items-center gap-3">
                <AuthImage
                  uri={coreMediaUrl(protectedPackCover(pack))}
                  cacheKey={`vocabulary-cover:${pack.id}:${pack.coverImageId}`}
                  locked={pack.locked}
                  fallbackVariant="cover"
                  compactFallback
                  contentFit="cover"
                  className="rounded-xl"
                  style={{ height: 54, width: 54 }}
                />
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="h2" accessibilityRole="header">{packTitle(pack, i18n.language)}</Text>
                  <Text variant="caption" className="text-muted-foreground">
                    {t('vocabularyStudy.packCounts', { units: pack.unitCount, entries: pack.entryCount })}
                  </Text>
                </View>
              </View>
              <VocabularyProgress completed={pack.completedEntries} total={pack.entryCount} compact />
            </View>

            <PracticeResumeBanner packId={pack.id} />

            <PracticeModeStrip
              scope={{ type: 'PACK', id: pack.id }}
              availability={modeAvailability}
            />

            <Text variant="h3" accessibilityRole="header" className="pt-0.5">
              {t('vocabularyStudy.units')}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState title={t('vocabularyStudy.emptyUnits')} message={t('vocabularyStudy.emptyPacksMessage')} />
        }
        renderItem={({ item, index }) => {
          const isFirst = index === 0;
          const isLast = index === safeUnits.length - 1;
          return (
            <AnimatedPressable
              accessibilityRole="button"
              className={cn(
                'min-h-16 flex-row items-center gap-3 border-x border-border/50 bg-surface px-3.5 py-3',
                isFirst && 'rounded-t-[20px] border-t',
                isLast && 'rounded-b-[20px] border-b',
                !isLast && 'border-b border-border/40',
              )}
              onPress={() => router.push(buildVocabularyUnitRoute(item.id))}
              accessibilityLabel={t('vocabularyStudy.a11y.unit', {
                title: item.title,
                level: item.level ? t('vocabularyStudy.a11y.level', { level: item.level }) : '',
                entries: item.entryCount,
                completed: item.completedEntries,
              })}
              accessibilityHint={t('vocabularyStudy.a11y.unitHint')}
            >
              <View className="h-9 w-9 items-center justify-center rounded-xl bg-surface-subtle">
                <Text variant="caption" numeric className="font-bold text-foreground">
                  {String(index + 1).padStart(2, '0')}
                </Text>
              </View>
              <View className="min-w-0 flex-1 gap-1">
                <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                  <Text variant="body" className="shrink font-semibold">{item.title}</Text>
                  <CefrBadge level={unitLevelBadge(item)} />
                </View>
                <VocabularyProgress completed={item.completedEntries} total={item.entryCount} compact />
              </View>
              <Icon icon={ChevronRight} tone="muted" size="inline" />
            </AnimatedPressable>
          );
        }}
      />
    </StudyFrame>
  );
}
