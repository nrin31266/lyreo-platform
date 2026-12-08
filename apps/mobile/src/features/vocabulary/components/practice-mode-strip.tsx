import { History, Layers, Shuffle, SlidersHorizontal } from 'lucide-react-native';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { buildVocabularyFlashcardRoute, buildVocabularyHistoryRoute } from '@/navigation/routes';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  type PracticeScope,
} from '@/navigation/vocabulary-practice-route';
import { layout } from '@/theme';
import type { ModeAvailability, PracticeMode } from '../study-types';
import { ORDERED_PRACTICE_MODES, PRACTICE_MODE_META } from './practice-mode-meta';

export function PracticeModeStrip({
  scope,
  availability,
}: {
  scope: PracticeScope;
  availability: ModeAvailability;
}) {
  const { t } = useTranslation('mobile');
  const router = useRouter();
  const { fontScale } = useWindowDimensions();

  const mixedCount = availability.MIXED ?? 0;
  const hasAnyPractice = ORDERED_PRACTICE_MODES.some((mode) => (availability[mode] ?? 0) > 0);
  const scopeParams = scope.type === 'UNIT' ? { unitId: scope.id } : { packId: scope.id };

  const startInstantFlashcards = () => {
    router.push(
      buildVocabularyFlashcardRoute({
        ...scopeParams,
        scope: 'DUE_AND_NEW',
        limit: 30,
        autoStart: true,
      }),
    );
  };

  const startInstantMixed = () => {
    if (mixedCount <= 0) return;
    router.push(
      buildVocabularyPracticeRoute({
        kind: 'CREATE',
        input: {
          scope,
          mode: 'MIXED',
          limit: Math.min(20, mixedCount),
          autoStart: true,
        },
      }),
    );
  };

  const openCustomSetup = () => {
    if (mixedCount <= 0) return;
    router.push(
      buildVocabularyPracticeRoute({
        kind: 'CREATE',
        input: {
          scope,
          mode: 'MIXED',
          limit: Math.min(20, mixedCount),
          autoStart: false,
        },
      }),
    );
  };

  const startMode = (mode: PracticeMode) => {
    const count = availability[mode] ?? 0;
    if (count <= 0) return;
    router.push(
      buildVocabularyModeRoute({
        scope,
        mode,
        limit: Math.min(15, count),
        autoStart: true,
      }),
    );
  };

  return (
    <View className="gap-2">
      <View className={fontScale >= layout.largeTextScale ? 'gap-2' : 'flex-row items-center gap-2'}>
        <View className={fontScale >= layout.largeTextScale ? 'gap-2' : 'flex-1 flex-row gap-2'}>
          <Button
            className="min-h-11 flex-1 rounded-2xl"
            labelClassName="shrink"
            leftIcon={<Icon icon={Layers} tone="primaryForeground" size="inline" />}
            onPress={startInstantFlashcards}
          >
            {t('vocabularyHub.instantFlashcards')}
          </Button>
          <Button
            variant="secondary"
            className="min-h-11 flex-1 rounded-2xl"
            labelClassName="shrink"
            disabled={mixedCount <= 0}
            leftIcon={<Icon icon={Shuffle} tone={mixedCount > 0 ? 'primary' : 'muted'} size="inline" />}
            onPress={startInstantMixed}
          >
            {t('vocabularyHub.instantPractice')}
          </Button>
        </View>
        <IconButton
          accessibilityLabel={t('vocabularyHub.historyLink')}
          icon={<Icon icon={History} size="inline" tone="muted" />}
          onPress={() => router.push(buildVocabularyHistoryRoute(scopeParams))}
        />
      </View>

      {!hasAnyPractice ? (
        <Text variant="caption" className="text-muted-foreground">
          {t('vocabularyStudy.noEligibleQuestions')}
        </Text>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-1.5 pr-2"
      >
        {ORDERED_PRACTICE_MODES.map((mode) => {
          const meta = PRACTICE_MODE_META[mode];
          const count = availability[mode] ?? 0;
          const disabled = count <= 0;
          return (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ disabled }}
              accessibilityLabel={`${t(`vocabularyStudy.modes.${mode}`)} (${count})`}
              disabled={disabled}
              onPress={() => startMode(mode)}
              className={cn(
                'min-h-9 flex-row items-center gap-1.5 rounded-full border border-border/80 bg-surface px-3 py-1.5 active:opacity-80',
                disabled ? 'opacity-45' : '',
              )}
            >
              <View className={cn('h-5 w-5 items-center justify-center rounded-full', meta.bgClass)}>
                <Icon icon={meta.icon} size={12} tone={meta.tone} />
              </View>
              <Text variant="caption" className="font-semibold text-foreground">
                {t(`vocabularyStudy.modes.${mode}`)}
              </Text>
              <Text variant="micro" numeric className="text-muted-foreground">
                {count}
              </Text>
            </Pressable>
          );
        })}

        {mixedCount > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('vocabularyHub.customizeSession')}
            onPress={openCustomSetup}
            className="min-h-9 flex-row items-center gap-1.5 rounded-full border border-primary/30 bg-primary-subtle px-3 py-1.5 active:opacity-80"
          >
            <Icon icon={SlidersHorizontal} size={12} tone="primary" />
            <Text variant="caption" className="font-semibold text-primary">
              {t('vocabularyHub.customizeSession')}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
