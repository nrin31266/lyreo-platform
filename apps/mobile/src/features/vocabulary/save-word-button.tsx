import { Bookmark, BookmarkCheck } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, type ButtonProps } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import {
  useSaveVocabulary,
  type SaveVocabularyItemInput,
  type SavedVocabularyItem,
} from './use-save-vocabulary';

export type SaveWordButtonProps = {
  item: SaveVocabularyItemInput;
  saved?: boolean;
  onSaved?: (savedItem: SavedVocabularyItem) => void;
  onError?: (error: unknown) => void;
  onOpenCollectionPicker?: (
    item: SaveVocabularyItemInput,
    saveWithCollections: (collectionIds?: string[]) => Promise<SavedVocabularyItem | undefined>,
  ) => void;
  size?: ButtonProps['size'];
  variant?: ButtonProps['variant'];
  className?: string;
  disabled?: boolean;
};

export function SaveWordButton({
  item,
  saved = false,
  onSaved,
  onError,
  onOpenCollectionPicker,
  size = 'sm',
  variant = 'outline',
  className,
  disabled = false,
}: SaveWordButtonProps) {
  const { t } = useTranslation(['mobile', 'common']);
  const [locallySaved, setLocallySaved] = useState(false);
  const {
    saveItem,
    isSaving,
    upgradeError,
    isUpgradeSheetOpen,
    dismissUpgradePrompt,
  } = useSaveVocabulary();

  const isSaved = saved || locallySaved;

  const performSave = useCallback(
    async (collectionIds?: string[]): Promise<SavedVocabularyItem | undefined> => {
      try {
        const result = await saveItem(
          collectionIds ? { ...item, collectionIds } : item,
        );
        setLocallySaved(true);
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

  const handlePress = useCallback(() => {
    if (onOpenCollectionPicker) {
      onOpenCollectionPicker(item, performSave);
      return;
    }
    void performSave();
  }, [item, onOpenCollectionPicker, performSave]);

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
        className={className}
        loading={isSaving}
        disabled={disabled}
        accessibilityState={{ disabled: Boolean(disabled || isSaving), busy: isSaving, selected: isSaved }}
        leftIcon={
          <Icon
            icon={isSaved ? BookmarkCheck : Bookmark}
            size={16}
            tone={isSaved ? 'primary' : 'foreground'}
          />
        }
        onPress={handlePress}
      >
        {label}
      </Button>
      <UpgradePromptSheet
        open={isUpgradeSheetOpen}
        onClose={dismissUpgradePrompt}
        error={upgradeError}
        featureLabel={item.term}
      />
    </>
  );
}
