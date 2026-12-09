import { FlatList, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '@/components/ui/card';
import { CefrBadge, PartOfSpeechBadge, partOfSpeechLabels } from '@/components/study/study-badges';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/states/empty-state';
import { AuthImage } from '@/media/auth-image';
import { buildVocabularyEntryRoute, buildVocabularyFlashcardRoute, buildVocabularyPackRoute } from '@/navigation/routes';
import { useVocabularyUnit } from './study-queries';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { useStudyAccess } from './use-study-access';
import { primaryMeaning, protectedEntryMedia, unitLevelBadge } from './study-presentation';
import type { StudyEntry } from './study-types';
import { VocabularyCardPreview } from './components/vocabulary-card-preview';
import { coreMediaUrl, PracticeAvailability, StudyAccessBlocked, StudyFailure, StudyFrame, StudyLoading, VocabularyProgress } from './components/study-shared';

export function VocabularyUnitScreen({ unitId }: { unitId: string | null }) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter(), query = useVocabularyUnit(unitId), insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const access = useStudyAccess(query.data);
  const fallback = query.data ? buildVocabularyPackRoute(query.data.packId) : undefined;
  if (!unitId || query.isError) return <StudyFrame fallbackHref={fallback}><StudyFailure invalid={!unitId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame fallbackHref={fallback}><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading /></StudyFrame>;
  const unit = query.data;
  const entryLabel = (entry: StudyEntry) => {
    const progress = entry.progressStatus === 'COMPLETED' ? t('vocabularyStudy.completed')
      : entry.progressStatus === 'IN_PROGRESS' ? t('vocabularyStudy.a11y.inProgress')
        : entry.progressStatus === 'NOT_STARTED' ? t('vocabularyStudy.a11y.notStarted') : '';
    const sense = entry.content.senses[0];
    const parts = partOfSpeechLabels(t, entry.content.senses.map(item => item.pos)).join(', ');
    return t('vocabularyStudy.a11y.entry', { description: [entry.term, parts, primaryMeaning(sense, i18n.language), progress].filter(Boolean).join('. ') });
  };
  return <StudyFrame fallbackHref={fallback}><FlatList data={unit.entries} keyExtractor={entry => entry.id} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
    contentContainerStyle={{ paddingBottom: insets.bottom + 20, gap: 8 }}
    ListHeaderComponent={<View className="gap-3 pb-3"><View className="flex-row items-center gap-2"><Text variant="h2" accessibilityRole="header" className="flex-1">{unit.title}</Text><CefrBadge level={unitLevelBadge(unit)} /></View>
      <VocabularyProgress completed={unit.completedEntries} total={unit.entryCount} />
      <VocabularyCardPreview key={unit.id} entries={unit.entries} unitId={unit.id}
        onOpenEntry={id => router.push(buildVocabularyEntryRoute(unit.id, id))} />
      <View className={fontScale >= 1.3 ? 'gap-2' : 'flex-row gap-2'}><Button className="min-h-12 flex-1" labelClassName="shrink" onPress={() => router.push(buildVocabularyFlashcardRoute({ unitId: unit.id, scope: 'DUE_AND_NEW', limit: 30 }))}>{t('vocabularyFlashcards.title')}</Button>
      <Button variant="outline" className="min-h-12 flex-1" labelClassName="shrink" disabled={unit.modeAvailability.GUESS_WORD <= 0} onPress={() => router.push(buildVocabularyGuessRoute({ kind: 'CREATE', input: { scope: { type: 'UNIT', id: unit.id }, limit: Math.min(30, unit.modeAvailability.GUESS_WORD) } }))}>{t('guessWord.title')}</Button></View>
      <Text variant="h2">{t('vocabularyStudy.entries')}</Text></View>}
    ListEmptyComponent={<EmptyState title={t('vocabularyStudy.emptyEntries')} message={t('vocabularyStudy.emptyPacksMessage')} />}
    renderItem={({ item }) => <Card padding="sm" className="rounded-none border-0 border-b border-border bg-background" onPress={() => router.push(buildVocabularyEntryRoute(unit.id, item.id))} accessibilityLabel={entryLabel(item)} accessibilityHint={t('vocabularyStudy.a11y.entryHint')}>
      <View className="flex-row items-center gap-3">{item.imageId ? <AuthImage uri={coreMediaUrl(protectedEntryMedia(item, 'image'))} cacheKey={`vocabulary-entry:${item.id}:${item.revision}:${item.imageId}`} fallbackVariant="cover" compactFallback contentFit="contain" style={{ width: 44, height: 44 }} /> : null}
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="h3" className="shrink">{item.term}</Text>
            <PartOfSpeechBadge pos={item.content.senses.map(sense => sense.pos)} className="self-center" />
          </View>
          <Text numberOfLines={2}>{primaryMeaning(item.content.senses[0], i18n.language)}</Text>
          {item.progressStatus === 'COMPLETED' ? <Text variant="caption" className="text-success">{t('vocabularyStudy.completed')}</Text> : null}
        </View>
      </View>
    </Card>}
    ListFooterComponent={<View className="pt-3"><PracticeAvailability availability={unit.modeAvailability} onGuess={() => router.push(buildVocabularyGuessRoute({ kind: 'CREATE', input: { scope: { type: 'UNIT', id: unit.id }, limit: Math.min(30, unit.modeAvailability.GUESS_WORD) } }))} /></View>} />
  </StudyFrame>;
}
