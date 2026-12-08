import { useState } from 'react';
import { History, Layers, Shuffle, SlidersHorizontal } from 'lucide-react-native';
import { View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { buildVocabularyFlashcardRoute, buildVocabularyHistoryRoute } from '@/navigation/routes';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  type PracticeScope,
} from '@/navigation/vocabulary-practice-route';
import { layout } from '@/theme';
import type { ModeAvailability, PracticeMode } from '../study-types';
import { SwitchModeSheet } from './switch-mode-sheet';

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
  const [modeSheetOpen, setModeSheetOpen] = useState(false);

  const mixedCount = availability.MIXED ?? 0;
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
      <View className={fontScale >= layout.largeTextScale ? 'gap-2' : 'flex-row gap-2'}>
        <Button
          className="min-h-11 flex-1 rounded-2xl"
          labelClassName="shrink"
          leftIcon={<Icon icon={Layers} tone="primaryForeground" size="inline" />}
          onPress={startInstantFlashcards}
        >
          {t('vocabularyHub.instantFlashcards')}
        </Button>
        <Button
          variant="outline"
          className="min-h-11 flex-1 rounded-2xl"
          labelClassName="shrink"
          disabled={mixedCount <= 0}
          leftIcon={<Icon icon={Shuffle} tone={mixedCount > 0 ? 'primary' : 'muted'} size="inline" />}
          onPress={startInstantMixed}
        >
          {t('vocabularyHub.instantPractice')}
        </Button>
      </View>

      <View className="flex-row items-center gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="min-h-10 rounded-full border border-border bg-surface px-3.5"
          leftIcon={<Icon icon={SlidersHorizontal} size="inline" tone="muted" />}
          onPress={() => setModeSheetOpen(true)}
        >
          {t('vocabularyHub.chooseMode')}
        </Button>
        <View className="flex-1" />
        <IconButton
          accessibilityLabel={t('vocabularyHub.historyLink')}
          icon={<Icon icon={History} size="inline" tone="muted" />}
          onPress={() => router.push(buildVocabularyHistoryRoute(scopeParams))}
        />
      </View>

      {modeSheetOpen ? (
        <SwitchModeSheet
          open={modeSheetOpen}
          onClose={() => setModeSheetOpen(false)}
          currentMode="MIXED"
          availability={availability}
          onSelectFlashcards={startInstantFlashcards}
          onSelectPracticeMode={startMode}
          onCustomize={mixedCount > 0 ? openCustomSetup : undefined}
        />
      ) : null}
    </View>
  );
}
