import { Check, ChevronRight, SlidersHorizontal } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Icon } from '@/components/ui/icon';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { STANDARD_PRACTICE_MODES, type ModeAvailability, type PracticeMode } from '../study-types';
import { FLASHCARD_MODE_ICON, PRACTICE_MODE_META } from './practice-mode-meta';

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
  const guessMeta = PRACTICE_MODE_META.GUESS_WORD;
  const guessCount = availability?.GUESS_WORD;
  const guessUnavailable = guessCount !== undefined && guessCount <= 0;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t('vocabularyHub.switchModeTitle')}
      closeLabel={t('savedVocabulary.cancel')}
    >
      <View className="gap-3.5 pb-4">
        <Text variant="caption" className="text-muted-foreground">
          {t('vocabularyHub.switchModeSubtitle')}
        </Text>

        {/* Cluster 1: Spaced Repetition (Flashcards & Guess Word) */}
        <View className="gap-1.5">
          <Text variant="micro" className="font-bold uppercase tracking-wider text-muted-foreground">
            {t('vocabularyHub.srsClusterTitle')}
          </Text>
          <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
            {onSelectFlashcards ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: currentMode === 'FLASHCARDS' }}
                className={cn(
                  'min-h-[58px] flex-row items-center gap-3 border-b border-border/40 px-3.5 py-2.5 active:bg-muted/60',
                  currentMode === 'FLASHCARDS' && 'bg-primary-subtle/75',
                )}
                onPress={() => {
                  onClose();
                  onSelectFlashcards();
                }}
              >
                <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-subtle">
                  <Icon icon={FLASHCARD_MODE_ICON} size="inline" tone="primary" />
                </View>
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text className="font-semibold text-foreground">{t('vocabularyFlashcards.title')}</Text>
                  <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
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

            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: currentMode === 'GUESS_WORD', disabled: guessUnavailable }}
              disabled={guessUnavailable}
              className={cn(
                'min-h-[58px] flex-row items-center gap-3 px-3.5 py-2.5 active:bg-muted/60',
                currentMode === 'GUESS_WORD' && 'bg-primary-subtle/75',
                guessUnavailable && 'opacity-50',
              )}
              onPress={
                guessUnavailable
                  ? undefined
                  : () => {
                      onClose();
                      onSelectPracticeMode('GUESS_WORD');
                    }
              }
            >
              <View className={cn('h-9 w-9 shrink-0 items-center justify-center rounded-md', guessMeta.bgClass)}>
                <Icon icon={guessMeta.icon} size="inline" tone={guessMeta.tone} />
              </View>
              <View className="min-w-0 flex-1 gap-0.5">
                <Text className="font-semibold text-foreground">{t('vocabularyStudy.modes.GUESS_WORD')}</Text>
                <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
                  {t('vocabularyPractice.modeDescriptions.GUESS_WORD')}
                </Text>
              </View>
              {!guessUnavailable ? (
                <Icon
                  icon={currentMode === 'GUESS_WORD' ? Check : ChevronRight}
                  size="inline"
                  tone={currentMode === 'GUESS_WORD' ? 'primary' : 'muted'}
                />
              ) : null}
            </Pressable>
          </View>
        </View>

        {/* Cluster 2: Active Practice (Choose multiple of 6 modes or pick 1) */}
        <View className="gap-1.5">
          <Text variant="micro" className="font-bold uppercase tracking-wider text-muted-foreground">
            {t('vocabularyHub.practiceClusterTitle')}
          </Text>

          {onCustomize ? (
            <Pressable
              accessibilityRole="button"
              className="min-h-12 flex-row items-center gap-3 rounded-lg border border-primary/35 bg-primary-subtle/50 px-3.5 py-2.5 active:bg-muted/60"
              onPress={() => {
                onClose();
                onCustomize();
              }}
            >
              <View className="h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-subtle">
                <Icon icon={SlidersHorizontal} size="inline" tone="primary" />
              </View>
              <View className="min-w-0 flex-1">
                <Text className="font-semibold text-primary">{t('vocabularyHub.customizePractice')}</Text>
              </View>
              <Icon icon={ChevronRight} size="inline" tone="primary" />
            </Pressable>
          ) : null}

          <View className="overflow-hidden rounded-lg border border-border/70 bg-surface">
            {STANDARD_PRACTICE_MODES.map((mode, index) => {
              const meta = PRACTICE_MODE_META[mode];
              const count = availability?.[mode];
              const unavailable = count !== undefined && count <= 0;
              const active = currentMode === mode;
              const isLast = index === STANDARD_PRACTICE_MODES.length - 1;

              return (
                <Pressable
                  key={mode}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: unavailable }}
                  disabled={unavailable}
                  className={cn(
                    'min-h-[54px] flex-row items-center gap-3 px-3.5 py-2 active:bg-muted/60',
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
                  <View className={cn('h-9 w-9 shrink-0 items-center justify-center rounded-md', meta.bgClass)}>
                    <Icon icon={meta.icon} size="inline" tone={meta.tone} />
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
                    <Text variant="caption" numberOfLines={1} className="text-muted-foreground">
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
        </View>
      </View>
    </Sheet>
  );
}
