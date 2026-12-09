import { Check, ChevronRight, SlidersHorizontal } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import type { ModeAvailability, PracticeMode } from '../study-types';
import {
  FLASHCARD_MODE_ICON,
  ORDERED_PRACTICE_MODES,
  PRACTICE_MODE_META,
} from './practice-mode-meta';

export function SwitchModeSheet({
  open,
  onClose,
  currentMode,
  availability,
  onSelectFlashcards,
  onSelectPracticeMode,
  onCustomize,
}: {
  open: boolean;
  onClose: () => void;
  currentMode: PracticeMode | 'FLASHCARDS';
  availability?: ModeAvailability | null;
  onSelectFlashcards?: () => void;
  onSelectPracticeMode: (mode: PracticeMode) => void;
  onCustomize?: () => void;
}) {
  const { t } = useTranslation('mobile');

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('vocabularyHub.switchModeTitle')}
      closeLabel={t('savedVocabulary.cancel')}
    >
      <View className="gap-3 pb-4">
        <Text variant="caption" className="text-muted-foreground">
          {t('vocabularyHub.switchModeSubtitle')}
        </Text>

        <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
          {onSelectFlashcards ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: currentMode === 'FLASHCARDS' }}
              className={cn(
                'min-h-[60px] flex-row items-center gap-3 border-b border-border/40 px-3.5 py-2.5 active:bg-muted/60',
                currentMode === 'FLASHCARDS' && 'bg-primary-subtle/75',
              )}
              onPress={() => {
                onClose();
                onSelectFlashcards();
              }}
            >
              <View className="h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary-subtle">
                <Icon icon={FLASHCARD_MODE_ICON} size="control" tone="primary" />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="font-semibold text-foreground">{t('vocabularyFlashcards.title')}</Text>
                <Text variant="caption" numberOfLines={2} className="text-muted-foreground">
                  {t('vocabularyFlashcards.dueHelp')}
                </Text>
              </View>
              <Icon
                icon={currentMode === 'FLASHCARDS' ? Check : ChevronRight}
                size="inline"
                tone={currentMode === 'FLASHCARDS' ? 'primary' : 'muted'}
              />
            </Pressable>
          ) : null}

          {ORDERED_PRACTICE_MODES.map((mode, index) => {
            const meta = PRACTICE_MODE_META[mode];
            const count = availability?.[mode];
            const unavailable = count !== undefined && count <= 0;
            const active = currentMode === mode;
            const isLast = index === ORDERED_PRACTICE_MODES.length - 1;

            return (
              <Pressable
                key={mode}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled: unavailable }}
                disabled={unavailable}
                className={cn(
                  'min-h-[60px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60',
                  !isLast && 'border-b border-border/40',
                  active && 'bg-primary-subtle/75',
                  unavailable && 'opacity-50',
                )}
                onPress={
                  unavailable
                    ? undefined
                    : () => {
                        onClose();
                        onSelectPracticeMode(mode);
                      }
                }
              >
                <View className={cn('h-10 w-10 shrink-0 items-center justify-center rounded-md', meta.bgClass)}>
                  <Icon icon={meta.icon} size="control" tone={meta.tone} />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <View className="flex-row items-baseline justify-between gap-2">
                    <Text className="shrink font-semibold text-foreground" numberOfLines={1}>
                      {t(`vocabularyStudy.modes.${mode}`)}
                    </Text>
                    {count !== undefined ? (
                      <Text variant="caption" numeric className="shrink-0 font-medium text-muted-foreground">
                        {t('vocabularyStudy.questionCount', { count })}
                      </Text>
                    ) : null}
                  </View>
                  <Text variant="caption" numberOfLines={2} className="text-muted-foreground">
                    {unavailable
                      ? t('vocabularyStudy.noEligibleQuestions')
                      : t(`vocabularyPractice.modeDescriptions.${mode}`)}
                  </Text>
                </View>
                {!unavailable ? (
                  <Icon
                    icon={active ? Check : ChevronRight}
                    size="inline"
                    tone={active ? 'primary' : 'muted'}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>

        {onCustomize ? (
          <Pressable
            accessibilityRole="button"
            className="min-h-12 flex-row items-center gap-3 rounded-lg border border-dashed border-border bg-surface px-3.5 py-2.5 active:bg-muted/60"
            onPress={() => {
              onClose();
              onCustomize();
            }}
          >
            <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted">
              <Icon icon={SlidersHorizontal} size="inline" tone="foreground" />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="font-semibold text-foreground">{t('vocabularyHub.customizeSession')}</Text>
            </View>
            <Icon icon={ChevronRight} size="inline" tone="muted" />
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
}
