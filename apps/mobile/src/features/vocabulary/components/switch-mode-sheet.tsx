import { ChevronRight, SlidersHorizontal } from 'lucide-react-native';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/ui/card';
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
      <View className="gap-2.5 pb-4">
        <Text variant="caption" className="text-muted-foreground">
          {t('vocabularyHub.switchModeSubtitle')}
        </Text>

        {onSelectFlashcards ? (
          <Card
            padding="sm"
            className={cn(
              'flex-row items-center gap-3 rounded-2xl border',
              currentMode === 'FLASHCARDS' ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
            )}
            onPress={() => {
              onClose();
              onSelectFlashcards();
            }}
          >
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary-subtle">
              <Icon icon={FLASHCARD_MODE_ICON} size="inline" tone="primary" />
            </View>
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="font-semibold">{t('vocabularyFlashcards.title')}</Text>
              <Text variant="caption" className="text-muted-foreground">
                {t('vocabularyFlashcards.dueHelp')}
              </Text>
            </View>
            <Icon icon={ChevronRight} size="inline" tone="muted" />
          </Card>
        ) : null}

        {ORDERED_PRACTICE_MODES.map((mode) => {
          const meta = PRACTICE_MODE_META[mode];
          const count = availability?.[mode];
          const unavailable = count !== undefined && count <= 0;
          const active = currentMode === mode;

          return (
            <Card
              key={mode}
              padding="sm"
              className={cn(
                'flex-row items-center gap-3 rounded-2xl border',
                active ? 'border-primary bg-primary-subtle' : 'border-border bg-surface',
                unavailable ? 'opacity-50' : '',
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
              <View className={cn('h-10 w-10 items-center justify-center rounded-xl', meta.bgClass)}>
                <Icon icon={meta.icon} size="inline" tone={meta.tone} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <View className="flex-row items-center gap-2">
                  <Text className="font-semibold">{t(`vocabularyStudy.modes.${mode}`)}</Text>
                  {count !== undefined ? (
                    <Text variant="caption" numeric className="text-muted-foreground">
                      {t('vocabularyStudy.questionCount', { count })}
                    </Text>
                  ) : null}
                </View>
                <Text variant="caption" className="text-muted-foreground">
                  {unavailable
                    ? t('vocabularyStudy.noEligibleQuestions')
                    : t(`vocabularyPractice.modeDescriptions.${mode}`)}
                </Text>
              </View>
              {!unavailable ? <Icon icon={ChevronRight} size="inline" tone="muted" /> : null}
            </Card>
          );
        })}

        {onCustomize ? (
          <Card
            padding="sm"
            className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border bg-surface"
            onPress={() => {
              onClose();
              onCustomize();
            }}
          >
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-muted">
              <Icon icon={SlidersHorizontal} size="inline" tone="foreground" />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="font-semibold">{t('vocabularyHub.customizeSession')}</Text>
            </View>
            <Icon icon={ChevronRight} size="inline" tone="muted" />
          </Card>
        ) : null}
      </View>
    </Sheet>
  );
}
