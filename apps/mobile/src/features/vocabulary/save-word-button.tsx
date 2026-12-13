import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { Bookmark, BookmarkCheck } from 'lucide-react-native';
import { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '@/api/errors';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { useOptionalToast } from '@/components/ui/toast';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { CollectionPickerSheet } from './components/collection-picker-sheet';
import {
  useSaveVocabulary,
  type SaveVocabularyItemInput,
  type SavedVocabularyItem,
} from './use-save-vocabulary';

export type SaveWordButtonProps = {
  item: SaveVocabularyItemInput;
  saved?: boolean;
  /** Let a parent with a synchronized per-sense cache own the saved state without remounting this button. */
  controlled?: boolean;
  cardId?: string | null;
  onSaved?: (savedItem: SavedVocabularyItem) => void;
  onDeleted?: () => void;
  onError?: (error: unknown) => void;
  onOpenCollectionPicker?: (
    item: SaveVocabularyItemInput,
    saveWithCollections: (collectionIds?: string[]) => Promise<SavedVocabularyItem | undefined>,
  ) => void;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
  disabled?: boolean;
  iconOnly?: boolean;
};

export function SaveWordButton(props: SaveWordButtonProps) {
  const { item } = props;
  // Reused flashcards and word sheets must never inherit the previous word's card ID.
  // A saved-state refresh, in contrast, must keep the toast action connected.
  const identity = JSON.stringify([
    item.sourceEntryId, item.senseIndex, item.lexiconSenseId, item.headwordId,
    item.term, item.partOfSpeech, item.meaningVi, item.definitionEn, item.sourceContextType, item.sourceContextId,
  ]);
  return <SaveWordAction key={identity} {...props} />;
}

function SaveWordAction({
  item,
  saved = false,
  controlled = false,
  cardId = null,
  onSaved,
  onDeleted,
  onError,
  onOpenCollectionPicker,
  size = 'sm',
  variant = 'outline',
  className,
  disabled = false,
  iconOnly = false,
}: SaveWordButtonProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const toast = useOptionalToast();
  const [locallySaved, setLocallySaved] = useState(false);
  const [locallyRemoved, setLocallyRemoved] = useState(false);
  const [localCardId, setLocalCardId] = useState<string | null>(null);
  const saving = useRef(false);
  const visit = useRef(0);
  useFocusEffect(useCallback(() => () => { visit.current += 1; }, []));
  const [pickerOpen, setPickerOpen] = useState(false);
  const {
    saveItem,
    isSaving,
    upgradeError,
    isUpgradeSheetOpen,
    dismissUpgradePrompt,
  } = useSaveVocabulary();

  const isSaved = controlled ? saved : !locallyRemoved && (saved || locallySaved);
  const effectiveCardId = isSaved ? cardId ?? localCardId : null;

  const performSave = useCallback(
    async (collectionIds?: string[]): Promise<SavedVocabularyItem | undefined> => {
      if (saving.current) return;
      const origin = visit.current;
      saving.current = true;
      try {
        const result = await saveItem(
          collectionIds ? { ...item, collectionIds } : item,
        );
        if (origin !== visit.current) return;
        setLocallyRemoved(false);
        setLocallySaved(true);
        setLocalCardId(result.id);
        onSaved?.(result);
        return result;
      } catch (error) {
        if (origin !== visit.current) return;
        const forbidden = error instanceof ApiError && (error.status === 403 || error.kind === 'forbidden');
        if (!onError && !forbidden && !collectionIds) {
          toast?.showToast({ tone: 'error', message: t('savedVocabulary.saveError') });
        }
        onError?.(error);
        return undefined;
      } finally {
        saving.current = false;
      }
    },
    [item, onError, onSaved, saveItem, t, toast],
  );

  const openPicker = useCallback(() => {
    if (onOpenCollectionPicker) {
      onOpenCollectionPicker(item, performSave);
      return;
    }
    setPickerOpen(true);
  }, [item, onOpenCollectionPicker, performSave]);

  const handlePress = useCallback(() => {
    if (isSaved) {
      openPicker();
      return;
    }
    if (onOpenCollectionPicker) {
      onOpenCollectionPicker(item, performSave);
      return;
    }
    const origin = visit.current;
    void performSave().then((result) => {
      if (!result) return;
      void Haptics.selectionAsync().catch(() => undefined);
      toast?.showToast({
        tone: 'success',
        message: t('savedVocabulary.savedToDefaultToast'),
        actionLabel: t('savedVocabulary.changeCollection'),
        onAction: () => { if (visit.current === origin) setPickerOpen(true); },
      });
    });
  }, [isSaved, item, onOpenCollectionPicker, openPicker, performSave, t, toast]);

  const label = isSaving
    ? t('savedVocabulary.saving')
    : isSaved
      ? t('savedVocabulary.saved')
      : t('savedVocabulary.save');

  return (
    <>
      <Button
        size={size}
        variant={isSaved ? 'secondary' : variant}
        className={iconOnly ? 'h-12 w-12 gap-0 px-0' : className}
        accessibilityLabel={iconOnly ? label : undefined}
        loading={isSaving}
        disabled={disabled}
        accessibilityState={{ disabled: Boolean(disabled || isSaving), busy: isSaving, selected: isSaved }}
        leftIcon={
          <Icon
            icon={isSaved ? BookmarkCheck : Bookmark}
            size="inline"
            tone={isSaved ? 'primary' : 'foreground'}
          />
        }
        onPress={handlePress}
        onLongPress={disabled || isSaving ? undefined : openPicker}
      >
        {iconOnly ? null : label}
      </Button>
      {pickerOpen ? (
        <CollectionPickerSheet
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          item={item}
          cardId={effectiveCardId}
          saveWithCollections={performSave}
          onDeleted={() => {
            setLocallySaved(false);
            setLocallyRemoved(true);
            setLocalCardId(null);
            onDeleted?.();
          }}
        />
      ) : null}
      <UpgradePromptSheet
        open={isUpgradeSheetOpen}
        onClose={dismissUpgradePrompt}
        error={upgradeError}
        featureLabel={item.term}
      />
    </>
  );
}
