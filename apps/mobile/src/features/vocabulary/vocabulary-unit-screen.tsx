import { useCallback, useState } from 'react';
import { FlatList, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { Icon } from '@/components/ui/icon';
import { CefrBadge, PartOfSpeechBadge, partOfSpeechLabels } from '@/components/study/study-badges';
import { Text } from '@/components/ui/text';
import { EmptyState } from '@/components/states/empty-state';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import { buildVocabularyEntryRoute, buildVocabularyPackRoute } from '@/navigation/routes';
import { useVocabularyUnit } from './study-queries';
import { useStudyAccess } from './use-study-access';
import { primaryMeaning, protectedEntryMedia, unitLevelBadge } from './study-presentation';
import type { StudyEntry } from './study-types';
import { PracticeModeStrip } from './components/practice-mode-strip';
import { PracticeResumeBanner } from './components/practice-resume-banner';
import { VocabularyCardPreview } from './components/vocabulary-card-preview';
import {
  coreMediaUrl,
  StudyAccessBlocked,
  StudyFailure,
  StudyFrame,
  StudyLoading,
  VocabularyProgress,
} from './components/study-shared';

export function VocabularyUnitScreen({ unitId }: { unitId: string | null }) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter(), query = useVocabularyUnit(unitId), insets = useSafeAreaInsets();
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await query.refetch();
    } finally {
      setManualRefreshing(false);
    }
  }, [query]);
  const access = useStudyAccess(query.data);
  const fallback = query.data ? buildVocabularyPackRoute(query.data.packId) : undefined;
  if (!unitId || query.isError) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid={!unitId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame fallbackHref={fallback}><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading variant="unit" /></StudyFrame>;
  const unit = query.data;
  const entries = Array.isArray(unit.entries) ? unit.entries : [];

  const entryLabel = (entry: StudyEntry) => {
    const progress = entry.progressStatus === 'COMPLETED' ? t('vocabularyStudy.completed')
      : entry.progressStatus === 'IN_PROGRESS' ? t('vocabularyStudy.a11y.inProgress')
        : entry.progressStatus === 'NOT_STARTED' ? t('vocabularyStudy.a11y.notStarted') : '';
    const sense = entry.content.senses[0];
    const parts = partOfSpeechLabels(t, entry.content.senses.map(item => item.pos)).join(', ');
    return t('vocabularyStudy.a11y.entry', { description: [entry.term, parts, primaryMeaning(sense, i18n.language), progress].filter(Boolean).join('. ') });
  };

  return (
    <StudyFrame fallbackHref={fallback}>
      <FlatList
        data={entries}
        keyExtractor={entry => entry.id}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            <View className="gap-2">
              <View className="flex-row items-center gap-2">
                <Text variant="h2" accessibilityRole="header" className="flex-1">{unit.title}</Text>
                <CefrBadge level={unitLevelBadge(unit)} />
              </View>
              <VocabularyProgress completed={unit.completedEntries} total={unit.entryCount} compact />
            </View>

            <PracticeResumeBanner unitId={unit.id} />

            <PracticeModeStrip
              scope={{ type: 'UNIT', id: unit.id }}
              availability={unit.modeAvailability}
            />

            <VocabularyCardPreview
              key={unit.id}
              entries={entries}
              unitId={unit.id}
              onOpenEntry={id => router.push(buildVocabularyEntryRoute(unit.id, id))}
            />

            <Text variant="h3" accessibilityRole="header" className="pt-0.5">
              {t('vocabularyStudy.entries')}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <EmptyState title={t('vocabularyStudy.emptyEntries')} message={t('vocabularyStudy.emptyPacksMessage')} />
        }
        renderItem={({ item, index }) => {
          const ipa = item.content.ipaUk ?? item.content.ipaUs;
          const isFirst = index === 0;
          const isLast = index === entries.length - 1;
          return (
            <AnimatedPressable
              accessibilityRole="button"
              className={cn(
                'flex-row items-center gap-3 border-x border-border/50 bg-surface px-3.5 py-3',
                isFirst && 'rounded-t-[20px] border-t',
                isLast && 'rounded-b-[20px] border-b',
                !isLast && 'border-b border-border/40',
              )}
              onPress={() => router.push(buildVocabularyEntryRoute(unit.id, item.id))}
              accessibilityLabel={entryLabel(item)}
              accessibilityHint={t('vocabularyStudy.a11y.entryHint')}
            >
              {item.imageId ? (
                <AuthImage
                  uri={coreMediaUrl(protectedEntryMedia(item, 'image'))}
                  cacheKey={`vocabulary-entry:${item.id}:${item.revision}:${item.imageId}`}
                  fallbackVariant="cover"
                  compactFallback
                  contentFit="contain"
                  className="rounded-xl"
                  style={{ width: 42, height: 42 }}
                />
              ) : null}
              <View className="min-w-0 flex-1 gap-0.5">
                <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                  <Text variant="h3" className="shrink">{item.term}</Text>
                  <PartOfSpeechBadge pos={item.content.senses.map(sense => sense.pos)} className="self-center" />
                </View>
                {ipa ? (
                  <Text variant="caption" className="text-muted-foreground">{ipa}</Text>
                ) : null}
                <Text numberOfLines={2}>{primaryMeaning(item.content.senses[0], i18n.language)}</Text>
                {item.progressStatus === 'COMPLETED' ? (
                  <Text variant="caption" className="font-semibold text-success">{t('vocabularyStudy.completed')}</Text>
                ) : null}
              </View>
              <Icon icon={ChevronRight} tone="muted" size="inline" />
            </AnimatedPressable>
          );
        }}
      />
    </StudyFrame>
  );
}
