import {
  ArrowRightLeft,
  BookOpen,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FolderMinus,
  FolderPlus,
  Layers,
  MoreVertical,
  Pause,
  Pencil,
  RotateCcw,
  Square,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '@/api/errors';
import { EmptyState } from '@/components/states/empty-state';
import { ErrorState } from '@/components/states/error-state';
import { FlipCard } from '@/components/study/flip-card';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Screen } from '@/components/ui/screen';
import { SearchInput } from '@/components/ui/search-input';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Text } from '@/components/ui/text';
import { useOptionalToast } from '@/components/ui/toast';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { cn } from '@/lib/utils';
import { AuthImage } from '@/media/auth-image';
import {
  APP_ROUTES,
  buildLexiconSearchRoute,
  buildVocabularyDueRoute,
} from '@/navigation/routes';
import { resolveCollectionPreset } from './collection-presets';
import {
  useAddCollectionItems,
  useCollectionItemsInfinite,
  useDeleteCollection,
  useDeleteSavedCard,
  useMoveCollectionItems,
  useRemoveCollectionItem,
  useVocabularyCollections,
} from './collections-queries';
import type { CollectionItem, SrsState, VocabularyCollection } from './collections-types';
import { CollectionFormSheet } from './components/collection-form-sheet';
import { coreMediaUrl } from './components/study-shared';
import { useSavedCardAudio } from './use-saved-card-audio';

const SRS_BADGE_TONE: Record<SrsState, 'info' | 'warning' | 'primary' | 'success'> = {
  NEW: 'info',
  DUE: 'warning',
  LEARNING: 'primary',
  MASTERED: 'success',
};

export function VocabularyCollectionScreen({ collectionId }: { collectionId: string | null }) {
  const { t, i18n } = useTranslation('mobile');
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useOptionalToast();

  const collectionsQuery = useVocabularyCollections();
  const collection = useMemo(
    () => collectionsQuery.data?.find((c) => c.id === collectionId) ?? null,
    [collectionId, collectionsQuery.data],
  );

  const [searchText, setSearchText] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchText.trim()), 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  const itemsQuery = useCollectionItemsInfinite(collectionId, debouncedQuery, 20);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const handleManualRefresh = useCallback(async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([collectionsQuery.refetch(), itemsQuery.refetch()]);
    } finally {
      setManualRefreshing(false);
    }
  }, [collectionsQuery, itemsQuery]);
  const items = useMemo(
    () => itemsQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [itemsQuery.data],
  );

  const audio = useSavedCardAudio(true);
  const addItems = useAddCollectionItems();
  const moveItems = useMoveCollectionItems();
  const removeItem = useRemoveCollectionItem();
  const deleteCard = useDeleteSavedCard();
  const deleteCollection = useDeleteCollection();

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeCard, setActiveCard] = useState<CollectionItem | null>(null);
  const [targetSheetMode, setTargetSheetMode] = useState<'MOVE' | 'ADD' | null>(null);
  const [targetCardIds, setTargetCardIds] = useState<string[]>([]);
  const [confirmDeleteCard, setConfirmDeleteCard] = useState<CollectionItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [confirmDeleteCol, setConfirmDeleteCol] = useState(false);
  const [quickFlipOpen, setQuickFlipOpen] = useState(false);
  const [quickFlipIndex, setQuickFlipIndex] = useState(0);
  const [quickFlipped, setQuickFlipped] = useState(false);
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const preset = resolveCollectionPreset(collection?.coverPreset);
  const otherCollections = useMemo(
    () => (collectionsQuery.data ?? []).filter((c) => c.id !== collectionId),
    [collectionId, collectionsQuery.data],
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const openTargetSheet = (mode: 'MOVE' | 'ADD', cardIds: string[]) => {
    setTargetCardIds(cardIds);
    setTargetSheetMode(mode);
  };

  const handleTargetSelection = async (targetCollection: VocabularyCollection) => {
    if (!collectionId || !targetCardIds.length || !targetSheetMode) return;
    const mode = targetSheetMode;
    const ids = targetCardIds;
    setTargetSheetMode(null);
    setActionError(null);
    try {
      if (mode === 'MOVE') {
        await moveItems.mutateAsync({
          sourceCollectionId: collectionId,
          targetCollectionId: targetCollection.id,
          cardIds: ids,
        });
      } else {
        await addItems.mutateAsync({ collectionId: targetCollection.id, cardIds: ids });
      }
      setSelectMode(false);
      setSelectedIds([]);
      toast?.showToast({ tone: 'success', message: t('savedVocabulary.updatedToast') });
    } catch {
      setActionError(t('vocabularyCollections.errors.load'));
    }
  };

  const handleRemoveFromCollection = async (card: CollectionItem) => {
    if (!collectionId) return;
    setActiveCard(null);
    setActionError(null);
    try {
      await removeItem.mutateAsync({ collectionId, cardId: card.id });
    } catch {
      setActionError(t('vocabularyCollections.errors.load'));
    }
  };

  const handleDeleteCard = async () => {
    if (!confirmDeleteCard) return;
    const target = confirmDeleteCard;
    setConfirmDeleteCard(null);
    setActionError(null);
    try {
      await deleteCard.mutateAsync(target.id);
    } catch {
      setActionError(t('vocabularyCollections.errors.load'));
    }
  };

  const handleDeleteCollection = async () => {
    if (!collectionId) return;
    setConfirmDeleteCol(false);
    try {
      await deleteCollection.mutateAsync(collectionId);
      if (router.canGoBack()) router.back();
      else router.replace(APP_ROUTES.tabs.vocabulary);
    } catch {
      setActionError(t('vocabularyCollections.errors.load'));
    }
  };

  const quickCard = items[quickFlipIndex];

  if (!collectionId) {
    return (
      <Screen scroll={false} contentWidth="reading">
        <StudySessionHeader backLabel={t('lexicon.back')} title={t('vocabularyCollections.collectionsTitle')} onBack={() => router.replace(APP_ROUTES.tabs.vocabulary)} />
        <EmptyState title={t('vocabularyStudy.errors.notFound')} message={t('vocabularyStudy.invalidLink')} />
      </Screen>
    );
  }

  return (
    <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
      <StudySessionHeader
        backLabel={t('lexicon.back')}
        title={collection?.name ?? t('vocabularyCollections.collectionsTitle')}
        onBack={() => {
          audio.stop();
          if (router.canGoBack()) router.back();
          else router.replace(APP_ROUTES.tabs.vocabulary);
        }}
        rightAction={
          collection && !collection.isDefault ? (
            <View className="flex-row items-center gap-1">
              <IconButton
                accessibilityLabel={t('vocabularyCollections.editCollection')}
                icon={<Icon icon={Pencil} size="inline" tone="muted" />}
                onPress={() => setEditOpen(true)}
              />
              <IconButton
                accessibilityLabel={t('vocabularyCollections.deleteCollection')}
                icon={<Icon icon={Trash2} size="inline" tone="destructive" />}
                onPress={() => setConfirmDeleteCol(true)}
              />
            </View>
          ) : undefined
        }
      />

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        refreshing={manualRefreshing}
        onRefresh={() => void handleManualRefresh()}
        onEndReached={() => {
          if (itemsQuery.hasNextPage && !itemsQuery.isFetchingNextPage) {
            void itemsQuery.fetchNextPage();
          }
        }}
        onEndReachedThreshold={0.4}
        contentContainerStyle={{
          paddingBottom: insets.bottom + (selectMode && selectedIds.length ? 96 : 24),
          flexGrow: 1,
        }}
        ListHeaderComponent={
          <View className="gap-3 pb-2">
            {collection ? (
              <View className="flex-row items-center gap-3 rounded-lg border border-border/70 bg-surface p-3">
                <View className={cn('h-11 w-11 items-center justify-center rounded-md', preset.bgClass)}>
                  <Icon icon={preset.icon} size="control" tone={preset.tone} />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="h3" className="font-bold">
                    {collection.name}
                  </Text>
                  <Text variant="caption" numeric className="text-muted-foreground">
                    {collection.dueCount > 0
                      ? t('vocabularyCollections.collectionMeta', {
                          total: collection.itemCount,
                          due: collection.dueCount,
                        })
                      : t('vocabularyCollections.collectionMetaNoDue', { total: collection.itemCount })}
                  </Text>
                </View>
              </View>
            ) : null}

            <View className="flex-row flex-wrap gap-2">
              {collection && collection.dueCount > 0 ? (
                <Button
                  size="sm"
                  className="min-h-11 flex-1"
                  leftIcon={<Icon icon={Layers} size="inline" tone="primaryForeground" />}
                  onPress={() => {
                    audio.stop();
                    router.push(
                      buildVocabularyDueRoute({
                        collectionId: collection.id,
                        collectionName: collection.name,
                      }),
                    );
                  }}
                >
                  {t('vocabularyCollections.dueInCollection', { count: collection.dueCount })}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                className="min-h-11"
                disabled={items.length === 0}
                leftIcon={<Icon icon={RotateCcw} size="inline" tone="primary" />}
                onPress={() => {
                  audio.stop();
                  setQuickFlipIndex(0);
                  setQuickFlipped(false);
                  setQuickFlipOpen(true);
                }}
              >
                {t('vocabularyCollections.quickFlip')}
              </Button>
              <Button
                size="sm"
                variant={selectMode ? 'secondary' : 'outline'}
                className="min-h-11"
                disabled={items.length === 0}
                onPress={() => {
                  setSelectMode((prev) => !prev);
                  setSelectedIds([]);
                }}
              >
                {t(selectMode ? 'vocabularyCollections.cancelSelect' : 'vocabularyCollections.multiSelect')}
              </Button>
            </View>

            <SearchInput
              value={searchText}
              onChangeText={setSearchText}
              placeholder={t('vocabularyCollections.searchPlaceholder')}
              clearLabel={t('vocabularyPractice.scrambleClear')}
            />

            {audio.isForbidden ? (
              <AlertBanner
                tone="warning"
                message={t('vocabularyCollections.plusAudioLocked')}
                actionLabel={t('vocabularyCollections.upgradeCta')}
                onAction={() => {
                  if (audio.error instanceof ApiError) setUpgradeError(audio.error);
                }}
              />
            ) : null}
            {actionError ? <AlertBanner tone="error" message={actionError} /> : null}
          </View>
        }
        ListEmptyComponent={
          itemsQuery.isPending ? (
            <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
              {[0, 1, 2].map((idx) => (
                <View
                  key={idx}
                  className={cn(
                    'flex-row items-center gap-3 px-3.5 py-2.5',
                    idx < 2 && 'border-b border-border/40',
                  )}
                >
                  <Skeleton className="h-12 w-12 rounded-md" />
                  <View className="flex-1 gap-1.5">
                    <Skeleton className="h-4 w-2/5 rounded-sm" />
                    <Skeleton className="h-3 w-3/4 rounded-sm" />
                  </View>
                </View>
              ))}
            </View>
          ) : itemsQuery.isError ? (
            <ErrorState
              message={t('vocabularyCollections.errors.load')}
              onRetry={() => void itemsQuery.refetch()}
            />
          ) : debouncedQuery ? (
            <EmptyState
              title={t('vocabularyCollections.emptySearch')}
              message={t('vocabularyCollections.emptySearchMessage')}
            />
          ) : (
            <EmptyState
              title={t('vocabularyCollections.emptyCollection')}
              message={t('vocabularyCollections.emptyCollectionMessage')}
            />
          )
        }
        renderItem={({ item, index }) => {
          const selected = selectedIds.includes(item.id);
          const isCurrentAudio = audio.currentCardId === item.id;
          const isAudioBusy = isCurrentAudio && audio.isLoading;
          const isAudioPlaying = isCurrentAudio && audio.isPlaying;
          const primaryText = i18n.language.startsWith('vi')
            ? item.meaningVi ?? item.definitionEn
            : item.definitionEn ?? item.meaningVi;
          const isFirst = index === 0;
          const isLast = index === items.length - 1;

          return (
            <Pressable
              accessibilityRole={selectMode ? 'button' : undefined}
              className={cn(
                'gap-2 border-x border-border/70 px-3.5 py-2.5',
                isFirst && 'rounded-t-lg border-t',
                isLast && 'rounded-b-lg border-b',
                !isLast && 'border-b border-border/40',
                selected ? 'bg-primary-subtle' : 'bg-surface',
                selectMode && 'active:opacity-80',
              )}
              onPress={selectMode ? () => toggleSelect(item.id) : undefined}
            >
              <View className="flex-row items-start gap-2.5">
                {selectMode ? (
                  <View className="pt-1">
                    <Icon
                      icon={selected ? CheckSquare : Square}
                      size="inline"
                      tone={selected ? 'primary' : 'muted'}
                    />
                  </View>
                ) : null}
                {item.imageUrl ? (
                  <AuthImage
                    uri={coreMediaUrl(item.imageUrl)}
                    cacheKey={`saved-image:${item.id}:${item.imageAssetId}`}
                    fallbackVariant="cover"
                    compactFallback
                    contentFit="cover"
                    className="rounded-md"
                    style={{ width: 48, height: 48 }}
                  />
                ) : null}
                <View className="min-w-0 flex-1 gap-1">
                  <View className="flex-row flex-wrap items-center gap-1.5">
                    <Text variant="h3" className="shrink font-bold">
                      {item.term}
                    </Text>
                    {item.partOfSpeech ? <PartOfSpeechBadge pos={item.partOfSpeech} /> : null}
                    <Badge
                      label={t(`vocabularyCollections.srsBadge.${item.srsState}`)}
                      tone={SRS_BADGE_TONE[item.srsState] ?? 'info'}
                    />
                  </View>
                  {item.ipa ? (
                    <Text variant="caption" className="text-muted-foreground">
                      {item.ipa}
                    </Text>
                  ) : null}
                  {primaryText ? <Text className="text-base">{primaryText}</Text> : null}
                </View>
                <View className="flex-row items-center">
                  {item.audioUrl ? (
                    <IconButton
                      accessibilityLabel={t('vocabularyStudy.listen', { label: item.term })}
                      disabled={isAudioBusy}
                      icon={
                        isAudioBusy ? (
                          <ActivityIndicator size="small" />
                        ) : (
                          <Icon
                            icon={isAudioPlaying ? Pause : audio.isForbidden && isCurrentAudio ? VolumeX : Volume2}
                            size="inline"
                            tone={audio.isForbidden && isCurrentAudio ? 'warning' : 'primary'}
                          />
                        )
                      }
                      onPress={() => void audio.playOrToggle(item.id, item.audioUrl, item.audioAssetId)}
                    />
                  ) : null}
                  {!selectMode ? (
                    <IconButton
                      accessibilityLabel={t('vocabularyCollections.cardActionsTitle')}
                      icon={<Icon icon={MoreVertical} size="inline" tone="muted" />}
                      onPress={() => setActiveCard(item)}
                    />
                  ) : null}
                </View>
              </View>
              {item.contextSentence ? (
                <View className="rounded-xl bg-surface-subtle px-3 py-2">
                  <Text variant="caption" className="font-medium">
                    {item.contextSentence}
                  </Text>
                  {item.contextTranslationVi ? (
                    <Text variant="caption" className="text-muted-foreground">
                      {item.contextTranslationVi}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />

      {/* Multi-select sticky bar */}
      {selectMode && selectedIds.length > 0 ? (
        <View
          className="absolute bottom-0 left-0 right-0 flex-row items-center gap-2 border-t border-border bg-surface-elevated px-4 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        >
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            leftIcon={<Icon icon={FolderPlus} size="inline" tone="primary" />}
            onPress={() => openTargetSheet('ADD', selectedIds)}
          >
            {t('vocabularyCollections.addSelected', { count: selectedIds.length })}
          </Button>
          <Button
            size="sm"
            className="flex-1"
            leftIcon={<Icon icon={ArrowRightLeft} size="inline" tone="primaryForeground" />}
            onPress={() => openTargetSheet('MOVE', selectedIds)}
          >
            {t('vocabularyCollections.moveSelected', { count: selectedIds.length })}
          </Button>
        </View>
      ) : null}

      {/* Card actions Sheet */}
      <Sheet
        open={activeCard !== null}
        onClose={() => setActiveCard(null)}
        title={activeCard?.term}
        closeLabel={t('savedVocabulary.cancel')}
      >
        {activeCard ? (
          <View className="gap-2 pb-4">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const target = activeCard;
                setActiveCard(null);
                openTargetSheet('ADD', [target.id]);
              }}
              className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 active:opacity-80"
            >
              <Icon icon={FolderPlus} size="inline" tone="primary" />
              <Text className="font-medium">{t('vocabularyCollections.actionAddCollections')}</Text>
            </Pressable>
            {otherCollections.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const target = activeCard;
                  setActiveCard(null);
                  openTargetSheet('MOVE', [target.id]);
                }}
                className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 active:opacity-80"
              >
                <Icon icon={ArrowRightLeft} size="inline" tone="foreground" />
                <Text className="font-medium">{t('vocabularyCollections.actionMove')}</Text>
              </Pressable>
            ) : null}
            {activeCard.collectionIds.length > 1 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => void handleRemoveFromCollection(activeCard)}
                className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 active:opacity-80"
              >
                <Icon icon={FolderMinus} size="inline" tone="warning" />
                <Text className="font-medium">{t('vocabularyCollections.actionRemoveFromCollection')}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const term = activeCard.term;
                setActiveCard(null);
                audio.stop();
                router.push(buildLexiconSearchRoute(term));
              }}
              className="min-h-12 flex-row items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 active:opacity-80"
            >
              <Icon icon={BookOpen} size="inline" tone="foreground" />
              <Text className="font-medium">{t('vocabularyCollections.actionDictionary')}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const target = activeCard;
                setActiveCard(null);
                setConfirmDeleteCard(target);
              }}
              className="min-h-12 flex-row items-center gap-3 rounded-xl border border-destructive/30 bg-destructive-subtle px-4 py-3 active:opacity-80"
            >
              <Icon icon={Trash2} size="inline" tone="destructive" />
              <Text className="font-medium text-destructive-subtle-foreground">
                {t('vocabularyCollections.actionDeleteCard')}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </Sheet>

      {/* Move / Add target collection Sheet */}
      <Sheet
        open={targetSheetMode !== null}
        onClose={() => setTargetSheetMode(null)}
        title={t(targetSheetMode === 'MOVE' ? 'vocabularyCollections.moveSheetTitle' : 'vocabularyCollections.addSheetTitle')}
        closeLabel={t('savedVocabulary.cancel')}
      >
        <View className="gap-2 pb-4">
          {otherCollections.map((col) => {
            const colPreset = resolveCollectionPreset(col.coverPreset);
            return (
              <Card
                key={col.id}
                padding="sm"
                className="flex-row items-center gap-3 rounded-xl border-border bg-surface"
                onPress={() => void handleTargetSelection(col)}
              >
                <View className={cn('h-10 w-10 items-center justify-center rounded-lg', colPreset.bgClass)}>
                  <Icon icon={colPreset.icon} size="inline" tone={colPreset.tone} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="font-semibold">{col.name}</Text>
                  <Text variant="caption" numeric>
                    {t('savedVocabulary.cardCount', { count: col.itemCount })}
                  </Text>
                </View>
                <Icon icon={ChevronRight} size="inline" tone="muted" />
              </Card>
            );
          })}
        </View>
      </Sheet>

      {/* Casual Quick-Flip Sheet (zero SRS impact) */}
      <Sheet
        open={quickFlipOpen && Boolean(quickCard)}
        onClose={() => {
          audio.stop();
          setQuickFlipOpen(false);
        }}
        title={t('vocabularyCollections.quickFlipTitle')}
        closeLabel={t('savedVocabulary.cancel')}
      >
        {quickCard ? (
          <View className="gap-3 pb-4">
            <Text variant="caption" className="text-center text-muted-foreground">
              {t('vocabularyCollections.quickFlipHint')}
            </Text>
            <FlipCard
              className="h-72"
              flipped={quickFlipped}
              onFlip={() => setQuickFlipped((v) => !v)}
              onSwipe={(dir) => {
                setQuickFlipped(false);
                setQuickFlipIndex((i) => Math.max(0, Math.min(items.length - 1, i + dir)));
              }}
              front={
                <Pressable
                  onPress={() => setQuickFlipped((v) => !v)}
                  className="flex-1 items-center justify-center gap-2 p-4"
                >
                  <Text variant="display" className="text-center">
                    {quickCard.term}
                  </Text>
                  {quickCard.partOfSpeech ? <PartOfSpeechBadge pos={quickCard.partOfSpeech} /> : null}
                  {quickCard.ipa ? (
                    <Text variant="caption" className="text-muted-foreground">
                      {quickCard.ipa}
                    </Text>
                  ) : null}
                  {quickCard.audioUrl ? (
                    <Button
                      size="sm"
                      variant="outline"
                      leftIcon={<Icon icon={Volume2} size="inline" tone="primary" />}
                      onPress={() => void audio.playOrToggle(quickCard.id, quickCard.audioUrl, quickCard.audioAssetId)}
                    >
                      {t('vocabularyPractice.playAudio')}
                    </Button>
                  ) : null}
                </Pressable>
              }
              back={
                <Pressable
                  onPress={() => setQuickFlipped((v) => !v)}
                  className="flex-1 items-center justify-center gap-2 p-4"
                >
                  <Text variant="h2" className="text-center font-bold">
                    {i18n.language.startsWith('vi')
                      ? quickCard.meaningVi ?? quickCard.definitionEn
                      : quickCard.definitionEn ?? quickCard.meaningVi}
                  </Text>
                  {quickCard.contextSentence ? (
                    <View className="rounded-xl bg-surface p-3">
                      <Text className="text-center text-sm">{quickCard.contextSentence}</Text>
                      {quickCard.contextTranslationVi ? (
                        <Text variant="caption" className="text-center text-muted-foreground">
                          {quickCard.contextTranslationVi}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </Pressable>
              }
            />
            <View className="flex-row items-center justify-between">
              <IconButton
                accessibilityLabel={t('vocabularyFlashcards.previousCard')}
                disabled={quickFlipIndex === 0}
                icon={<Icon icon={ChevronLeft} />}
                onPress={() => {
                  setQuickFlipped(false);
                  setQuickFlipIndex((i) => Math.max(0, i - 1));
                }}
              />
              <Text variant="caption" numeric>
                {quickFlipIndex + 1} / {items.length}
              </Text>
              <IconButton
                accessibilityLabel={t('vocabularyFlashcards.nextCard')}
                disabled={quickFlipIndex >= items.length - 1}
                icon={<Icon icon={ChevronRight} />}
                onPress={() => {
                  setQuickFlipped(false);
                  setQuickFlipIndex((i) => Math.min(items.length - 1, i + 1));
                }}
              />
            </View>
          </View>
        ) : null}
      </Sheet>

      <CollectionFormSheet
        open={editOpen}
        onClose={() => setEditOpen(false)}
        editing={collection}
      />

      <Dialog
        open={confirmDeleteCard !== null}
        onClose={() => setConfirmDeleteCard(null)}
        title={t('savedVocabulary.deleteConfirmTitle')}
        footer={
          <View className="gap-2">
            <Button variant="destructive" loading={deleteCard.isPending} onPress={() => void handleDeleteCard()}>
              {t('savedVocabulary.confirmDelete')}
            </Button>
            <Button variant="outline" onPress={() => setConfirmDeleteCard(null)}>
              {t('savedVocabulary.cancel')}
            </Button>
          </View>
        }
      >
        <Text>{t('savedVocabulary.deleteConfirmBody')}</Text>
      </Dialog>

      <Dialog
        open={confirmDeleteCol}
        onClose={() => setConfirmDeleteCol(false)}
        title={t('vocabularyCollections.deleteTitle', { name: collection?.name ?? '' })}
        footer={
          <View className="gap-2">
            <Button variant="destructive" loading={deleteCollection.isPending} onPress={() => void handleDeleteCollection()}>
              {t('vocabularyCollections.confirmDelete')}
            </Button>
            <Button variant="outline" onPress={() => setConfirmDeleteCol(false)}>
              {t('savedVocabulary.cancel')}
            </Button>
          </View>
        }
      >
        <Text>{t('vocabularyCollections.deleteBody')}</Text>
      </Dialog>

      <UpgradePromptSheet
        open={upgradeError !== null}
        onClose={() => setUpgradeError(null)}
        error={upgradeError}
      />
    </Screen>
  );
}
