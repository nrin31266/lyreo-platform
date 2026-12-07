import { FlatList, View, useWindowDimensions } from 'react-native';
import { ChevronRight, Layers } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Card } from '@/components/ui/card';
import { Icon } from '@/components/ui/icon';
import { CefrBadge } from '@/components/study/study-badges';
import { Text } from '@/components/ui/text';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/states/empty-state';
import { AuthImage } from '@/media/auth-image';
import { buildVocabularyFlashcardRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { useVocabularyPack } from './study-queries';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import { layout } from '@/theme';
import { packTitle, protectedPackCover, unitLevelBadge } from './study-presentation';
import { useStudyAccess } from './use-study-access';
import { coreMediaUrl, PracticeAvailability, StudyAccessBlocked, StudyFailure, StudyFrame, StudyLoading, VocabularyProgress } from './components/study-shared';

export function VocabularyPackScreen({ packId }: { packId: string | null }) {
  const { t, i18n } = useTranslation('mobile'), router = useRouter(), query = useVocabularyPack(packId), insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const access = useStudyAccess(query.data?.pack);
  if (!packId || query.isError) return <StudyFrame><StudyFailure invalid={!packId} error={query.error} onRetry={() => void query.refetch()} /></StudyFrame>;
  if (access.blocked) return <StudyFrame><StudyAccessBlocked access={access} /></StudyFrame>;
  if (!query.data) return <StudyFrame><StudyLoading /></StudyFrame>;
  const { pack, units, modeAvailability } = query.data;
  return <StudyFrame><FlatList data={units} keyExtractor={unit => unit.id} refreshing={query.isRefetching} onRefresh={() => void query.refetch()}
    contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
    ListHeaderComponent={(
      <View className="gap-3 pb-2">
        <View className="gap-3 rounded-xl bg-primary-subtle p-3">
          <View className="flex-row items-center gap-3">
            <AuthImage uri={coreMediaUrl(protectedPackCover(pack))}
              cacheKey={`vocabulary-cover:${pack.id}:${pack.coverImageId}`}
              locked={pack.locked} fallbackVariant="cover" compactFallback contentFit="cover"
              className="rounded-md" style={{ height: 64, width: 64 }} />
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="h1" accessibilityRole="header">{packTitle(pack, i18n.language)}</Text>
              <Text variant="caption">{t('vocabularyStudy.packCounts', { units: pack.unitCount, entries: pack.entryCount })}</Text>
            </View>
          </View>
          <VocabularyProgress completed={pack.completedEntries} total={pack.entryCount} compact />
        </View>
        <View className={fontScale >= layout.largeTextScale ? 'gap-2' : 'flex-row gap-2'}>
          <Button className="min-h-12 flex-1" labelClassName="shrink" leftIcon={<Icon icon={Layers} tone="primaryForeground" size="inline" />}
            onPress={() => router.push(buildVocabularyFlashcardRoute({ packId: pack.id, scope: 'DUE_AND_NEW', limit: 30 }))}>
            {t('vocabularyFlashcards.title')}
          </Button>
          <Button variant="outline" className="min-h-12 flex-1" labelClassName="shrink" disabled={modeAvailability.GUESS_WORD <= 0}
            onPress={() => router.push(buildVocabularyGuessRoute({ kind: 'CREATE', input: { scope: { type: 'PACK', id: pack.id }, limit: Math.min(30, modeAvailability.GUESS_WORD) } }))}>
            {t('guessWord.title')}
          </Button>
        </View>
        <Text variant="h3" accessibilityRole="header" className="pt-1">{t('vocabularyStudy.units')}</Text>
      </View>
    )}
    ListEmptyComponent={<EmptyState title={t('vocabularyStudy.emptyUnits')} message={t('vocabularyStudy.emptyPacksMessage')} />}
    renderItem={({ item }) => <Card padding="none" className="min-h-12 flex-row items-center gap-3 rounded-none border-0 border-b border-border bg-background py-2" onPress={() => router.push(buildVocabularyUnitRoute(item.id))} accessibilityLabel={t('vocabularyStudy.a11y.unit', {
      title: item.title, level: item.level ? t('vocabularyStudy.a11y.level', { level: item.level }) : '', entries: item.entryCount, completed: item.completedEntries,
    })} accessibilityHint={t('vocabularyStudy.a11y.unitHint')}>
      <View className="min-w-0 flex-1 gap-1">
        <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
          <Text variant="body" className="shrink font-semibold">{item.title}</Text>
          <CefrBadge level={unitLevelBadge(item)} />
        </View>
        <VocabularyProgress completed={item.completedEntries} total={item.entryCount} compact />
      </View>
      <Icon icon={ChevronRight} tone="muted" size="inline" />
    </Card>}
    ListFooterComponent={<View className="pt-2"><PracticeAvailability availability={modeAvailability} onGuess={() => router.push(buildVocabularyGuessRoute({ kind: 'CREATE', input: { scope: { type: 'PACK', id: pack.id }, limit: Math.min(30, modeAvailability.GUESS_WORD) } }))} /></View>} />
  </StudyFrame>;
}
