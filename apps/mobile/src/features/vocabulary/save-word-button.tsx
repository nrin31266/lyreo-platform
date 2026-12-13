import * as Haptics from 'expo-haptics';
import { Bookmark, BookmarkCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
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

export function SaveWordButton({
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
  const [lastSavedCard, setLastSavedCard] = useState<SavedVocabularyItem | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const {
    saveItem,
    isSaving,
    upgradeError,
    isUpgradeSheetOpen,
    dismissUpgradePrompt,
  } = useSaveVocabulary();

  const isSaved = controlled ? saved : !locallyRemoved && (saved || locallySaved);
  const activeCard = controlled && (!isSaved || (cardId && lastSavedCard?.id !== cardId)) ? null : lastSavedCard;
  const effectiveCardId = activeCard?.id ?? cardId;

  const performSave = useCallback(
    async (collectionIds?: string[]): Promise<SavedVocabularyItem | undefined> => {
      try {
        const result = await saveItem(
          collectionIds ? { ...item, collectionIds } : item,
        );
        setLocallyRemoved(false);
        setLocallySaved(true);
        setLastSavedCard(result);
        onSaved?.(result);
        return result;
      } catch (error) {
        // 403 keeps the shared paywall; callers can also present localized failure feedback.
        onError?.(error);
        return undefined;
      }
    },
    [item, onError, onSaved, saveItem],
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
    void performSave().then((result) => {
      if (!result) return;
      void Haptics.selectionAsync().catch(() => undefined);
      toast?.showToast({
        tone: 'success',
        message: t('savedVocabulary.savedToDefaultToast'),
        actionLabel: t('savedVocabulary.changeCollection'),
        onAction: () => setPickerOpen(true),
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
        onLongPress={disabled ? undefined : openPicker}
      >
        {iconOnly ? null : label}
      </Button>
      {pickerOpen ? (
        <CollectionPickerSheet
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          item={item}
          cardId={effectiveCardId}
          initialCollectionIds={activeCard?.collectionIds}
          saveWithCollections={performSave}
          onCompleted={(savedCard) => {
            setLocallyRemoved(false);
            setLocallySaved(true);
            setLastSavedCard(savedCard);
            onSaved?.(savedCard);
          }}
          onDeleted={() => {
            setLocallySaved(false);
            setLocallyRemoved(true);
            setLastSavedCard(null);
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
