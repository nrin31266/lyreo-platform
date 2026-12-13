import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { Check, Plus, Trash2 } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import { getCardCollectionIds, updateCardCollections } from '../collection-memberships';
import { COLLECTION_PRESETS, resolveCollectionPreset } from '../collection-presets';
import {
  invalidatePersonalVocabulary,
  useCreateCollection,
  useDeleteSavedCard,
  useVocabularyCollections,
} from '../collections-queries';
import type { CollectionCoverPreset } from '../collections-types';
import type { SaveVocabularyItemInput, SavedVocabularyItem } from '../use-save-vocabulary';

export function CollectionPickerSheet({
  open,
  onClose,
  item,
  cardId,
  saveWithCollections,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  item: SaveVocabularyItemInput;
  cardId?: string | null;
  saveWithCollections: (collectionIds?: string[]) => Promise<SavedVocabularyItem | undefined>;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation(['mobile', 'common']);
  const toast = useOptionalToast();
  const client = useApiClient();
  const cache = useQueryClient();
  const collectionsQuery = useVocabularyCollections(open);
  const memberships = useQuery({
    queryKey: queryKeys.vocabulary.savedMemberships(cardId),
    enabled: open && Boolean(cardId),
    queryFn: ({ signal }) => getCardCollectionIds(client, cardId!, signal),
    staleTime: 15_000,
    refetchOnMount: true,
    retry: false,
  });
  const createCollection = useCreateCollection();
  const deleteCard = useDeleteSavedCard();
  const [draft, setDraft] = useState<string[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPreset, setNewPreset] = useState<CollectionCoverPreset>('BLUE_BOOK');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const working = useRef(false);
  const operation = useRef<AbortController | null>(null);
  useFocusEffect(useCallback(() => () => {
    operation.current?.abort();
  }, []));

  const collections = collectionsQuery.data ?? [];
  const defaultId = collections.find(col => col.isDefault)?.id;
  const original = cardId ? memberships.data ?? [] : defaultId ? [defaultId] : [];
  const selectedIds = draft ?? original;
  const pending = collectionsQuery.isPending || Boolean(cardId && (memberships.isPending || memberships.isFetching));
  const failed = collectionsQuery.isError || Boolean(cardId && memberships.isError)
    || [...original, ...selectedIds].some(id => !collections.some(col => col.id === id));
  const busy = saving || createCollection.isPending;
  const unchanged = cardId && original.length === selectedIds.length && original.every(id => selectedIds.includes(id));
  const tooMany = !cardId && selectedIds.length > 50;
  const invalid = !selectedIds.length || tooMany;

  function toggleCollection(id: string) {
    if (working.current) return;
    setErrorMsg(null);
    setDraft(previous => {
      const ids = previous ?? original;
      return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
    });
  }

  async function handleCreateInline() {
    if (working.current) return;
    const clean = newName.trim();
    if (!clean) {
      setErrorMsg(t('vocabularyCollections.errors.blankName'));
      return;
    }
    working.current = true;
    setErrorMsg(null);
    try {
      const created = await createCollection.mutateAsync({ name: clean, coverPreset: newPreset });
      setDraft([...selectedIds, created.id]);
      setNewName('');
      setCreating(false);
      void Haptics.selectionAsync().catch(() => undefined);
    } catch (error) {
      setErrorMsg(t(error instanceof ApiError && error.status === 409
        ? 'vocabularyCollections.errors.duplicateName' : 'vocabularyCollections.errors.load'));
    } finally {
      working.current = false;
    }
  }

  async function handleSave() {
    if (working.current || pending || failed || invalid || creating) return;
    if (unchanged) {
      onClose();
      return;
    }
    working.current = true;
    setSaving(true);
    setErrorMsg(null);
    const controller = new AbortController();
    operation.current = controller;
    try {
      if (cardId) {
        await updateCardCollections(client, cardId, original, selectedIds, controller.signal);
      } else {
        const saved = await saveWithCollections(selectedIds);
        if (!saved) {
          setErrorMsg(t('savedVocabulary.saveError'));
          return;
        }
      }
      if (controller.signal.aborted) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      toast?.showToast({ tone: 'success', message: t('savedVocabulary.updatedToast') });
      onClose();
    } catch {
      // A multi-collection change can partially succeed. Re-read before allowing a retry.
      setDraft(null);
      setErrorMsg(t('savedVocabulary.updateError'));
    } finally {
      if (cardId) void invalidatePersonalVocabulary(cache);
      working.current = false;
      operation.current = null;
      setSaving(false);
    }
  }

  async function handleDeleteCard() {
    if (!cardId || working.current) return;
    working.current = true;
    setConfirmDelete(false);
    setSaving(true);
    try {
      await deleteCard.mutateAsync(cardId);
      onDeleted?.();
      onClose();
    } catch {
      setErrorMsg(t('savedVocabulary.deleteError'));
    } finally {
      working.current = false;
      setSaving(false);
    }
  }

  const retry = () => {
    setDraft(null);
    setErrorMsg(null);
    void collectionsQuery.refetch({ cancelRefetch: false });
    if (cardId) void memberships.refetch({ cancelRefetch: false });
  };

  return (
    <>
      <Sheet
        open={open}
        onClose={() => { if (!working.current) onClose(); }}
        title={t(cardId ? 'savedVocabulary.manageCollections' : 'savedVocabulary.chooseCollection')}
        closeLabel={t('common:actions.close')}
        footer={!creating && !failed ? (
          <View className="gap-2">
            {!pending && invalid ? <Text variant="caption" accessibilityLiveRegion="polite">
              {t(tooMany ? 'savedVocabulary.collectionLimit' : 'savedVocabulary.chooseAtLeastOne')}
            </Text> : null}
            <Button loading={saving} disabled={busy || pending || invalid} onPress={() => void handleSave()}>
              {unchanged || !selectedIds.length
                ? t('savedVocabulary.done')
                : t('savedVocabulary.saveToCount', { count: selectedIds.length })}
            </Button>
          </View>
        ) : undefined}
      >
        <View className="gap-2 pb-2">
          {item.term ? (
            <View className="gap-0.5 border-b border-border/60 pb-3">
              <Text variant="h3" selectable>{item.term}</Text>
              {item.meaningVi || item.definitionEn ? (
                <Text variant="caption" numberOfLines={2}>{item.meaningVi || item.definitionEn}</Text>
              ) : null}
            </View>
          ) : null}
          {errorMsg ? <AlertBanner tone="error" message={errorMsg} /> : null}
          {pending ? (
            <View className="gap-2">
              <Skeleton className="h-12 rounded-md" />
              <Skeleton className="h-12 rounded-md" />
            </View>
          ) : failed ? (
            <AlertBanner tone="error" message={t('vocabularyCollections.errors.load')}
              actionLabel={t('common:actions.retry')} onAction={retry} />
          ) : creating ? (
            <View className="gap-3 py-1">
              <Input
                label={t('vocabularyCollections.collectionNameLabel')}
                placeholder={t('savedVocabulary.createInlinePlaceholder')}
                value={newName}
                onChangeText={setNewName}
                editable={!busy}
                maxLength={120}
              />
              <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup">
                {COLLECTION_PRESETS.map(preset => {
                  const selected = newPreset === preset.key;
                  return (
                    <Pressable key={preset.key} accessibilityRole="radio" disabled={busy}
                      accessibilityState={{ checked: selected, disabled: busy }}
                      accessibilityLabel={t(`vocabularyCollections.presets.${preset.key}`)}
                      onPress={() => setNewPreset(preset.key)}
                      className={cn('h-11 w-11 items-center justify-center rounded-md', preset.bgClass,
                        selected && 'border-2 border-primary')}>
                      <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                    </Pressable>
                  );
                })}
              </View>
              <View className="flex-row flex-wrap gap-2">
                <Button size="sm" className="min-w-[136px] flex-1" loading={createCollection.isPending}
                  disabled={busy} onPress={() => void handleCreateInline()}>
                  {t('savedVocabulary.createAndSelect')}
                </Button>
                <Button variant="ghost" size="sm" disabled={busy}
                  onPress={() => { setCreating(false); setErrorMsg(null); }}>
                  {t('common:actions.cancel')}
                </Button>
              </View>
            </View>
          ) : (
            <>
              <Button size="sm" variant="ghost" disabled={busy} className="self-start px-1"
                labelClassName="text-primary" leftIcon={<Icon icon={Plus} size="inline" tone="primary" />}
                onPress={() => { setErrorMsg(null); setCreating(true); }}>
                {t('savedVocabulary.createInlineToggle')}
              </Button>
              <View className="overflow-hidden rounded-md border border-border/70 bg-surface">
                {collections.map((col, index) => {
                  const preset = resolveCollectionPreset(col.coverPreset);
                  const checked = selectedIds.includes(col.id);
                  return (
                    <Pressable key={col.id} accessibilityRole="checkbox" disabled={busy}
                      accessibilityState={{ checked, disabled: busy }}
                      accessibilityLabel={col.name} onPress={() => toggleCollection(col.id)}
                      className={cn('min-h-14 flex-row items-center gap-3 px-3 py-2 active:opacity-80',
                        checked && 'bg-primary-subtle/35', index > 0 && 'border-t border-border/50')}>
                      <View className={cn('h-9 w-9 shrink-0 items-center justify-center rounded-md', preset.bgClass)}>
                        <Icon icon={preset.icon} size="inline" tone={preset.tone} />
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text className="font-semibold">{col.name}</Text>
                        <Text variant="caption" numeric>
                          {col.isDefault ? `${t('savedVocabulary.defaultBadge')} · ` : ''}
                          {t('savedVocabulary.cardCount', { count: col.itemCount })}
                        </Text>
                      </View>
                      <View className={cn('h-5 w-5 shrink-0 items-center justify-center rounded-sm border',
                        checked ? 'border-primary bg-primary' : 'border-input bg-background')}>
                        {checked ? <Icon icon={Check} size="inline" tone="primaryForeground" /> : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              {cardId ? (
                <Button variant="ghost" size="sm" className="self-start px-1" labelClassName="text-destructive"
                  disabled={busy} leftIcon={<Icon icon={Trash2} size="inline" tone="destructive" />}
                  onPress={() => setConfirmDelete(true)}>
                  {t('savedVocabulary.deleteFromNotebook')}
                </Button>
              ) : null}
            </>
          )}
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
    </>
  );
}
