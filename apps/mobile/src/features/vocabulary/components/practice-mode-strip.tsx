import { useState } from 'react';
import { History, Layers, Lightbulb, Shuffle, SlidersHorizontal } from 'lucide-react-native';
import { View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Text } from '@/components/ui/text';
import { buildVocabularyFlashcardRoute, buildVocabularyHistoryRoute } from '@/navigation/routes';
import { buildVocabularyGuessRoute } from '@/navigation/vocabulary-guess-route';
import {
  buildVocabularyModeRoute,
  buildVocabularyPracticeRoute,
  type PracticeScope,
} from '@/navigation/vocabulary-practice-route';
import { layout } from '@/theme';
import { listPracticeSessions, switchPracticeSessionMode } from '../study-practice-api';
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
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { fontScale } = useWindowDimensions();
  const [modeSheetOpen, setModeSheetOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  const mixedCount = availability.MIXED ?? 0;
  const guessCount = availability.GUESS_WORD ?? 0;
  const scopeParams = scope.type === 'UNIT' ? { unitId: scope.id } : { packId: scope.id };

  const sessionListQuery = useQuery({
    queryKey: queryKeys.vocabulary.sessionList({
      ...scopeParams,
      status: 'OPEN',
      page: 0,
      size: 5,
    }),
    queryFn: ({ signal }) =>
      listPracticeSessions(client, { ...scopeParams, status: 'OPEN', page: 0, size: 5 }, signal),
    retry: false,
    staleTime: 15_000,
  });

  const openItems = Array.isArray(sessionListQuery.data?.items) ? sessionListQuery.data.items : [];
  const openPracticeSession = openItems.find(
    (item) =>
      item.status === 'OPEN'
      && item.mode !== 'GUESS_WORD'
      && Date.parse(item.expiresAt) > Date.now()
      && (scope.type === 'PACK' ? !item.unitId : item.unitId === scope.id),
  );
  const openGuessSession = openItems.find(
    (item) =>
      item.status === 'OPEN'
      && item.mode === 'GUESS_WORD'
      && Date.parse(item.expiresAt) > Date.now()
      && (scope.type === 'PACK' ? !item.unitId : item.unitId === scope.id),
  );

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

  const startGuessSrs = () => {
    if (guessCount <= 0) return;
    if (openGuessSession) {
      router.push(buildVocabularyGuessRoute({ kind: 'RESUME', sessionId: openGuessSession.id, ...scopeParams }));
      return;
    }
    router.push(
      buildVocabularyModeRoute({
        scope,
        mode: 'GUESS_WORD',
        limit: Math.min(15, guessCount),
        autoStart: true,
      }),
    );
  };

  const openOrSwitchPracticeMode = async (mode: PracticeMode, limit: number) => {
    if (mode === 'GUESS_WORD') {
      startGuessSrs();
      return;
    }
    if (openPracticeSession && !switching) {
      if (openPracticeSession.mode === mode) {
        router.push(buildVocabularyPracticeRoute({ kind: 'RESUME', sessionId: openPracticeSession.id, ...scopeParams }));
        return;
      }
      setSwitching(true);
      try {
        const updated = await switchPracticeSessionMode(
          client,
          openPracticeSession.id,
          { mode, limit },
          generateIdempotencyKey(),
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.vocabulary.sessions() }).catch(() => undefined);
        router.push(buildVocabularyPracticeRoute({ kind: 'RESUME', sessionId: updated.id, ...scopeParams }));
        return;
      } catch {
        // Fall through cleanly if prior session expired mid-flight.
      } finally {
        setSwitching(false);
      }
    }

    router.push(
      buildVocabularyModeRoute({
        scope,
        mode,
        limit,
        autoStart: true,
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
          limit: Math.min(15, mixedCount),
          autoStart: false,
        },
      }),
    );
  };

  const startMode = (mode: PracticeMode) => {
    if (mode === 'GUESS_WORD') {
      startGuessSrs();
      return;
    }
    const count = availability[mode] ?? 0;
    if (count <= 0) return;
    void openOrSwitchPracticeMode(mode, Math.min(15, count));
  };

  return (
    <View className="gap-2.5">
      {/* Cluster 1: Spaced Repetition (Flashcards & Guess SRS) */}
      <View className="gap-1.5">
        <Text variant="micro" className="font-bold uppercase tracking-wider text-muted-foreground">
          {t('vocabularyHub.srsClusterTitle')}
        </Text>
        <View className={fontScale >= layout.largeTextScale ? 'gap-2' : 'flex-row gap-2'}>
          <Button
            className="flex-1"
            labelClassName="shrink"
            leftIcon={<Icon icon={Layers} tone="primaryForeground" size="inline" />}
            onPress={startInstantFlashcards}
          >
            {t('vocabularyHub.instantFlashcards')}
          </Button>
          <Button
            variant="outline"
            className="flex-1"
            labelClassName="shrink"
            disabled={guessCount <= 0}
            leftIcon={<Icon icon={Lightbulb} tone={guessCount > 0 ? 'accent' : 'muted'} size="inline" />}
            onPress={startGuessSrs}
          >
            {t('vocabularyHub.guessSrsAction')}
          </Button>
        </View>
      </View>

      {/* Cluster 2: Practice (6 modes) + Customize + History */}
      <View className="gap-1.5">
        <Text variant="micro" className="font-bold uppercase tracking-wider text-muted-foreground">
          {t('vocabularyHub.practiceClusterTitle')}
        </Text>
        <View className="flex-row items-center gap-2">
          <Button
            variant="soft"
            size="sm"
            className="flex-1"
            labelClassName="shrink"
            loading={switching}
            disabled={mixedCount <= 0 || switching}
            leftIcon={<Icon icon={Shuffle} tone={mixedCount > 0 ? 'primary' : 'muted'} size="inline" />}
            onPress={openCustomSetup}
          >
            {t('vocabularyHub.instantPractice')}
          </Button>
          <IconButton
            variant="surface"
            size="sm"
            accessibilityLabel={t('vocabularyHub.chooseMode')}
            disabled={switching}
            icon={<Icon icon={SlidersHorizontal} size="inline" tone="muted" />}
            onPress={() => setModeSheetOpen(true)}
          />
          <IconButton
            variant="surface"
            size="sm"
            accessibilityLabel={t('vocabularyHub.historyLink')}
            icon={<Icon icon={History} size="inline" tone="muted" />}
            onPress={() => router.push(buildVocabularyHistoryRoute(scopeParams))}
          />
        </View>
      </View>

      {modeSheetOpen ? (
        <SwitchModeSheet
          open={modeSheetOpen}
          onClose={() => setModeSheetOpen(false)}
          currentMode={openPracticeSession?.mode ?? 'MIXED'}
          availability={availability}
          onSelectFlashcards={startInstantFlashcards}
          onSelectPracticeMode={startMode}
          onCustomize={mixedCount > 0 ? openCustomSetup : undefined}
        />
      ) : null}
    </View>
  );
}
