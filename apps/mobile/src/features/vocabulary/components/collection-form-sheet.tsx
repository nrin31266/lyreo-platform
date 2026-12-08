import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Input } from '@/components/ui/input';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { COLLECTION_PRESETS } from '../collection-presets';
import { useCreateCollection, useUpdateCollection } from '../collections-queries';
import type { CollectionCoverPreset, VocabularyCollection } from '../collections-types';

export function CollectionFormSheet({
  open,
  onClose,
  editing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  editing?: VocabularyCollection | null;
  onSaved?: (collection: VocabularyCollection) => void;
}) {
  const { t } = useTranslation('mobile');
  const createMutation = useCreateCollection();
  const updateMutation = useUpdateCollection();

  const [name, setName] = useState('');
  const [preset, setPreset] = useState<CollectionCoverPreset>('BLUE_BOOK');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? '');
    const matched = COLLECTION_PRESETS.find((p) => p.key === editing?.coverPreset);
    setPreset(matched?.key ?? 'BLUE_BOOK');
    setErrorMsg(null);
  }, [editing, open]);

  const busy = createMutation.isPending || updateMutation.isPending;

  const handleSubmit = async () => {
    const clean = name.trim();
    if (!clean) {
      setErrorMsg(t('vocabularyCollections.errors.blankName'));
      return;
    }
    setErrorMsg(null);
    try {
      const saved = editing
        ? await updateMutation.mutateAsync({ id: editing.id, name: clean, coverPreset: preset })
        : await createMutation.mutateAsync({ name: clean, coverPreset: preset });
      onSaved?.(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setErrorMsg(
          editing?.isDefault
            ? t('vocabularyCollections.errors.defaultProtected')
            : t('vocabularyCollections.errors.duplicateName'),
        );
      } else {
        setErrorMsg(t('vocabularyCollections.errors.load'));
      }
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t(editing ? 'vocabularyCollections.editCollection' : 'vocabularyCollections.createCollection')}
      closeLabel={t('savedVocabulary.cancel')}
    >
      <View className="gap-4 pb-4">
        <Input
          label={t('vocabularyCollections.collectionNameLabel')}
          placeholder={t('vocabularyCollections.collectionNamePlaceholder')}
          value={name}
          onChangeText={setName}
          maxLength={120}
          returnKeyType="done"
          onSubmitEditing={() => void handleSubmit()}
        />

        <View className="gap-2">
          <Text variant="subtitle">{t('vocabularyCollections.collectionPresetLabel')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {COLLECTION_PRESETS.map((item) => {
              const selected = item.key === preset;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  accessibilityLabel={t(`vocabularyCollections.presets.${item.key}`)}
                  onPress={() => setPreset(item.key)}
                  className={cn(
                    'min-h-12 w-[48%] flex-grow flex-row items-center gap-2.5 rounded-md border px-3 py-2.5 active:opacity-80',
                    selected ? 'border-primary bg-primary-subtle' : 'border-border/70 bg-surface',
                  )}
                >
                  <View className={cn('h-8 w-8 shrink-0 items-center justify-center rounded-sm', item.bgClass)}>
                    <Icon icon={item.icon} size="inline" tone={item.tone} />
                  </View>
                  <Text
                    variant="caption"
                    numberOfLines={1}
                    className={cn(
                      'min-w-0 flex-1',
                      selected ? 'font-semibold text-primary-subtle-foreground' : 'font-medium text-foreground',
                    )}
                  >
                    {t(`vocabularyCollections.presets.${item.key}`)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {errorMsg ? <AlertBanner tone="error" message={errorMsg} /> : null}

        <Button loading={busy} onPress={() => void handleSubmit()}>
          {t(editing ? 'vocabularyCollections.saveCollection' : 'vocabularyCollections.createConfirm')}
        </Button>
      </View>
    </Sheet>
  );
}
