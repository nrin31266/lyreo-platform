import * as Haptics from 'expo-haptics';
import { Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
  const { t } = useTranslation('mobile');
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

  useEffect(() => {
    if (!open) return;
    setCreating(false);
    setNewName('');
    setNewPreset('BLUE_BOOK');
    setErrorMsg(null);
    if (initialCollectionIds?.length) {
      setSelectedIds(initialCollectionIds);
    } else if (defaultCollection) {
      setSelectedIds([defaultCollection.id]);
    }
  }, [defaultCollection, initialCollectionIds, open]);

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
            <View className="rounded-xl bg-surface p-3">
              <Text variant="h3" className="font-bold">
                {item.term}
              </Text>
              {item.meaningVi || item.definitionEn ? (
                <Text variant="caption" numberOfLines={2}>
                  {item.meaningVi ?? item.definitionEn}
                </Text>
              ) : null}
            </View>
          ) : null}

          <Text variant="caption">{t('savedVocabulary.pickerHint')}</Text>

          {!creating ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setCreating(true)}
              className="min-h-12 flex-row items-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary-subtle px-3 py-2 active:opacity-80"
            >
              <Icon icon={Plus} size="inline" tone="primary" />
              <Text className="font-semibold text-primary-subtle-foreground">
                {t('savedVocabulary.createInlineToggle')}
              </Text>
            </Pressable>
          ) : (
            <View className="gap-2 rounded-xl border border-border bg-surface p-3">
              <Input
                label={t('vocabularyCollections.collectionNameLabel')}
                placeholder={t('savedVocabulary.createInlinePlaceholder')}
                value={newName}
                onChangeText={setNewName}
                maxLength={120}
              />
              <View className="flex-row flex-wrap gap-1.5">
                {COLLECTION_PRESETS.map((preset) => (
                  <Pressable
                    key={preset.key}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: newPreset === preset.key }}
                    accessibilityLabel={t(`vocabularyCollections.presets.${preset.key}`)}
                    onPress={() => setNewPreset(preset.key)}
                    className={cn(
                      'h-10 w-10 items-center justify-center rounded-lg border',
                      newPreset === preset.key ? 'border-primary bg-primary-subtle' : 'border-border bg-background',
                    )}
                  >
                    <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                  </Pressable>
                ))}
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
                  {t('savedVocabulary.cancel')}
                </Button>
              </View>
            </View>
          )}

          {collectionsQuery.isPending ? (
            <View className="gap-2">
              <Skeleton className="h-12 rounded-xl" />
              <Skeleton className="h-12 rounded-xl" />
            </View>
          ) : collectionsQuery.isError ? (
            <AlertBanner tone="error" message={t('vocabularyCollections.errors.load')} />
          ) : (
            <View className="gap-1">
              {collections.map((col) => {
                const preset = resolveCollectionPreset(col.coverPreset);
                const checked = selectedIds.includes(col.id);
                return (
                  <View
                    key={col.id}
                    className="flex-row items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1"
                  >
                    <View className={cn('h-8 w-8 items-center justify-center rounded-lg', preset.bgClass)}>
                      <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                    </View>
                    <View className="min-w-0 flex-1">
                      <Checkbox
                        checked={checked}
                        onCheckedChange={() => toggleCollection(col.id)}
                        label={col.name}
                      />
                    </View>
                    <View className="flex-row items-center gap-1.5">
                      {col.isDefault ? <Badge label={t('savedVocabulary.defaultBadge')} tone="outline" /> : null}
                      <Text variant="caption" numeric>
                        {t('savedVocabulary.cardCount', { count: col.itemCount })}
                      </Text>
                    </View>
                  </View>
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
