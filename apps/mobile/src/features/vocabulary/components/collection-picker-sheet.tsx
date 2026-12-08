import * as Haptics from 'expo-haptics';
import { Check, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalToast } from '@/components/ui/toast';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { cn } from '@/lib/utils';
import { COLLECTION_PRESETS, resolveCollectionPreset } from '../collection-presets';
import {
  useAddCollectionItems,
  useCreateCollection,
  useDeleteSavedCard,
  useRemoveCollectionItem,
  useVocabularyCollections,
} from '../collections-queries';
import type { CollectionCoverPreset } from '../collections-types';
import type { SaveVocabularyItemInput, SavedVocabularyItem } from '../use-save-vocabulary';

export function CollectionPickerSheet({
  open,
  onClose,
  item,
  cardId,
  initialCollectionIds,
  saveWithCollections,
  onCompleted,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  item: SaveVocabularyItemInput;
  cardId?: string | null;
  initialCollectionIds?: string[];
  saveWithCollections: (collectionIds?: string[]) => Promise<SavedVocabularyItem | undefined>;
  onCompleted?: (saved: SavedVocabularyItem) => void;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const toast = useOptionalToast();
  const collectionsQuery = useVocabularyCollections(open);
  const createCollection = useCreateCollection();
  const addItems = useAddCollectionItems();
  const removeItem = useRemoveCollectionItem();
  const deleteCard = useDeleteSavedCard();

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPreset, setNewPreset] = useState<CollectionCoverPreset>('BLUE_BOOK');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);

  const collections = collectionsQuery.data ?? [];
  const defaultCollection = useMemo(
    () => collections.find((col) => col.isDefault),
    [collections],
  );
  const defaultCollectionId = defaultCollection?.id;
  const didInitRef = useRef(false);

  useEffect(() => {
    if (!open) {
      didInitRef.current = false;
      return;
    }
    if (didInitRef.current) return;

    setCreating(false);
    setNewName('');
    setNewPreset('BLUE_BOOK');
    setErrorMsg(null);
    if (initialCollectionIds?.length) {
      setSelectedIds(initialCollectionIds);
      didInitRef.current = true;
    } else if (defaultCollectionId) {
      setSelectedIds([defaultCollectionId]);
      didInitRef.current = true;
    }
  }, [defaultCollectionId, initialCollectionIds, open]);

  const toggleCollection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id],
    );
  };

  const handleCreateInline = async () => {
    const clean = newName.trim();
    if (!clean) {
      setErrorMsg(t('vocabularyCollections.errors.blankName'));
      return;
    }
    setErrorMsg(null);
    try {
      const created = await createCollection.mutateAsync({ name: clean, coverPreset: newPreset });
      setSelectedIds((prev) => (prev.includes(created.id) ? prev : [...prev, created.id]));
      setNewName('');
      setCreating(false);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorMsg(t('vocabularyCollections.errors.duplicateName'));
      } else {
        setErrorMsg(t('vocabularyCollections.errors.load'));
      }
    }
  };

  const handleSave = async () => {
    const targetIds = selectedIds.length
      ? selectedIds
      : defaultCollection
        ? [defaultCollection.id]
        : [];
    setErrorMsg(null);
    setSaving(true);
    try {
      if (cardId && initialCollectionIds?.length) {
        const toAdd = targetIds.filter((id) => !initialCollectionIds.includes(id));
        const toRemove = initialCollectionIds.filter((id) => !targetIds.includes(id));
        await Promise.all([
          ...toAdd.map((collectionId) => addItems.mutateAsync({ collectionId, cardIds: [cardId] })),
          ...toRemove.map((collectionId) => removeItem.mutateAsync({ collectionId, cardId })),
        ]);
        toast?.showToast({ tone: 'success', message: t('savedVocabulary.updatedToast') });
        onClose();
      } else {
        const result = await saveWithCollections(targetIds.length ? targetIds : undefined);
        if (result) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
          toast?.showToast({ tone: 'success', message: t('savedVocabulary.updatedToast') });
          onCompleted?.(result);
          onClose();
        }
      }
    } catch (error) {
      if (error instanceof ApiError && (error.status === 403 || error.kind === 'forbidden')) {
        setUpgradeError(error);
      } else {
        setErrorMsg(t('savedVocabulary.saveError'));
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCard = async () => {
    if (!cardId) return;
    setConfirmDelete(false);
    setSaving(true);
    try {
      await deleteCard.mutateAsync(cardId);
      onDeleted?.();
      onClose();
    } catch {
      setErrorMsg(t('savedVocabulary.saveError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={onClose}
        title={t(cardId ? 'savedVocabulary.manageCollections' : 'savedVocabulary.chooseCollection')}
        closeLabel={t('savedVocabulary.cancel')}
      >
        <View className="gap-3 pb-4">
          {item.term ? (
            <View className="gap-0.5 rounded-md border border-border/60 bg-muted/50 px-3.5 py-2.5">
              <Text variant="h3" className="font-bold">
                {item.term}
              </Text>
              {item.meaningVi || item.definitionEn ? (
                <Text variant="caption" numberOfLines={2} className="text-muted-foreground">
                  {item.meaningVi ?? item.definitionEn}
                </Text>
              ) : null}
            </View>
          ) : null}

          <Text variant="caption" className="text-muted-foreground">
            {t('savedVocabulary.pickerHint')}
          </Text>

          {!creating ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCreating(true)}
              className="min-h-12 flex-row items-center gap-2 rounded-lg border border-dashed border-primary/50 bg-primary-subtle px-3.5 py-2.5 active:opacity-80"
            >
              <Icon icon={Plus} size="inline" tone="primary" />
              <Text className="font-semibold text-primary-subtle-foreground">
                {t('savedVocabulary.createInlineToggle')}
              </Text>
            </Pressable>
          ) : (
            <View className="gap-3 rounded-lg border border-border/70 bg-surface p-3.5">
              <Input
                label={t('vocabularyCollections.collectionNameLabel')}
                placeholder={t('savedVocabulary.createInlinePlaceholder')}
                value={newName}
                onChangeText={setNewName}
                maxLength={120}
              />
              <View className="flex-row flex-wrap gap-2">
                {COLLECTION_PRESETS.map((preset) => {
                  const selected = newPreset === preset.key;
                  return (
                    <Pressable
                      key={preset.key}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={t(`vocabularyCollections.presets.${preset.key}`)}
                      onPress={() => setNewPreset(preset.key)}
                      className={cn(
                        'h-10 w-10 items-center justify-center rounded-md',
                        selected
                          ? 'border-2 border-primary bg-primary-subtle'
                          : cn('border border-border/60', preset.bgClass),
                      )}
                    >
                      <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                    </Pressable>
                  );
                })}
              </View>
              <View className="flex-row gap-2">
                <Button
                  size="sm"
                  className="flex-1"
                  loading={createCollection.isPending}
                  onPress={() => void handleCreateInline()}
                >
                  {t('savedVocabulary.createAndSelect')}
                </Button>
                <Button variant="ghost" size="sm" onPress={() => setCreating(false)}>
                  {t('common:actions.cancel')}
                </Button>
              </View>
            </View>
          )}

          {collectionsQuery.isPending ? (
            <View className="gap-2">
              <Skeleton className="h-14 rounded-lg" />
              <Skeleton className="h-14 rounded-lg" />
            </View>
          ) : collectionsQuery.isError ? (
            <AlertBanner tone="error" message={t('vocabularyCollections.errors.load')} />
          ) : (
            <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
              {collections.map((col, index) => {
                const preset = resolveCollectionPreset(col.coverPreset);
                const checked = selectedIds.includes(col.id);
                const isLast = index === collections.length - 1;
                return (
                  <Pressable
                    key={col.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    accessibilityLabel={col.name}
                    onPress={() => toggleCollection(col.id)}
                    className={cn(
                      'min-h-14 flex-row items-center gap-3 px-3.5 py-2.5 active:opacity-80',
                      checked && 'bg-primary-subtle/35',
                      !isLast && 'border-b border-border/50',
                    )}
                  >
                    <View className={cn('h-10 w-10 shrink-0 items-center justify-center rounded-md', preset.bgClass)}>
                      <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                    </View>
                    <View className="min-w-0 flex-1 gap-0.5">
                      <View className="flex-row flex-wrap items-center gap-1.5">
                        <Text className="shrink font-semibold text-foreground">{col.name}</Text>
                        {col.isDefault ? <Badge label={t('savedVocabulary.defaultBadge')} tone="outline" /> : null}
                      </View>
                      <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
                        {t('savedVocabulary.cardCount', { count: col.itemCount })}
                      </Text>
                    </View>
                    <View
                      className={cn(
                        'h-6 w-6 shrink-0 items-center justify-center rounded-sm border',
                        checked ? 'border-primary bg-primary' : 'border-input bg-background',
                      )}
                    >
                      {checked ? <Icon icon={Check} size="inline" tone="primaryForeground" /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}

          {errorMsg ? <AlertBanner tone="error" message={errorMsg} /> : null}

          <Button
            loading={saving}
            disabled={collectionsQuery.isPending}
            onPress={() => void handleSave()}
          >
            {selectedIds.length
              ? t('savedVocabulary.saveToCount', { count: selectedIds.length })
              : t('savedVocabulary.done')}
          </Button>

          {cardId ? (
            <Button
              variant="ghost"
              disabled={saving}
              leftIcon={<Icon icon={Trash2} size="inline" tone="destructive" />}
              onPress={() => setConfirmDelete(true)}
            >
              {t('savedVocabulary.deleteFromNotebook')}
            </Button>
          ) : null}
        </View>
      </Sheet>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={t('savedVocabulary.deleteConfirmTitle')}
        footer={
          <View className="gap-2">
            <Button variant="destructive" onPress={() => void handleDeleteCard()}>
              {t('savedVocabulary.confirmDelete')}
            </Button>
            <Button variant="outline" onPress={() => setConfirmDelete(false)}>
              {t('savedVocabulary.cancel')}
            </Button>
          </View>
        }
      >
        <Text>{t('savedVocabulary.deleteConfirmBody')}</Text>
      </Dialog>

      <UpgradePromptSheet
        open={upgradeError !== null}
        onClose={() => setUpgradeError(null)}
        error={upgradeError}
        featureLabel={item.term}
      />
    </>
  );
}
