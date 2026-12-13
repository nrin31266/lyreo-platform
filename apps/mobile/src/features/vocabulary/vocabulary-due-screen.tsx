import * as Haptics from 'expo-haptics';
import { BookOpen, Pause, RotateCcw, Volume2, VolumeX } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePracticeActivity } from '@/features/study-time/use-practice-activity';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { EmptyState } from '@/components/states/empty-state';
import { FlipCard } from '@/components/study/flip-card';
import { PartOfSpeechBadge } from '@/components/study/study-badges';
import { StudyProgress } from '@/components/study/study-progress';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { Mascot } from '@/components/ui/mascot';
import { ProgressRing } from '@/components/ui/progress-ring';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { AuthImage } from '@/media/auth-image';
import {
  APP_ROUTES,
  buildLexiconSearchRoute,
  buildVocabularyCollectionRoute,
} from '@/navigation/routes';
import { getDueCards, reviewSavedCard } from './collections-api';
import { invalidateDueReviewProgress } from './collections-queries';
import type { DueCard, DueCardsPage } from './collections-types';
import { coreMediaUrl, StudyFailure, StudyLoading } from './components/study-shared';
import { SrsRatingBar } from './components/srs-rating-bar';
import {
  DueReviewBusyError,
  type PendingDueReview,
} from './due-review-coordinator';
import { getDueReviewCoordinator } from './due-review-store';
import { FLASHCARD_RATINGS, type FlashcardRating } from './flashcard-types';
import { studyErrorKey } from './study-presentation';
import { SrsStateBadge } from './components/flashcard-content';
import { useSavedCardAudio } from './use-saved-card-audio';

const BATCH_SIZE = 30;

export function VocabularyDueScreen({
  collectionId,
  collectionName,
  focusCardId,
}: {
  collectionId: string | null;
  collectionName?: string | null;
  focusCardId?: string | null;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const cache = useQueryClient();
  const router = useRouter();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { fontScale, height } = useWindowDimensions();

  const gate = useOptionalLearnerGate();
  const learnerId = gate?.status === 'ready' ? gate.me.id : null;
  const coordinator = useMemo(
    () => (learnerId ? getDueReviewCoordinator(learnerId, getMobileEnv().coreApiUrl) : null),
    [learnerId],
  );

  const [batchSeed, setBatchSeed] = useState(0);
  const dueQuery = useQuery({
    queryKey: [
      ...queryKeys.vocabulary.dueList({
        ...(collectionId ? { collectionId } : {}),
        page: 0,
        size: BATCH_SIZE,
      }),
      batchSeed,
    ],
    queryFn: ({ signal }) =>
      getDueCards(
        client,
        { ...(collectionId ? { collectionId } : {}), page: 0, size: BATCH_SIZE },
        signal,
      ),
    retry: false,
  });

  const [snapshot, setSnapshot] = useState<DueCardsPage | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [ratings, setRatings] = useState<Record<FlashcardRating, number>>({
    AGAIN: 0,
    HARD: 0,
    GOOD: 0,
    EASY: 0,
  });
  const [pending, setPending] = useState<PendingDueReview | null>(null);
  const [restored, setRestored] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [showLeave, setShowLeave] = useState(false);
  const [allowLeave, setAllowLeave] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [upgradeError, setUpgradeError] = useState<ApiError | null>(null);

  const busyRef = useRef(false);
  const mounted = useRef(true);
  const consumed = useRef(new Set<string>());
  const submittedHere = useRef<string | null>(null);
  const leaveAction = useRef<(() => void) | null>(null);
  const flipAutoplay = useRef(false);

  const audio = useSavedCardAudio(true);
  const cooldown = useRetryCooldown(error);
  const remainingCooldown = Math.max(cooldown, Math.ceil(((pending?.retryAt ?? 0) - now) / 1000));

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!dueQuery.data || snapshot) return;
    const focused = focusCardId ? dueQuery.data.items.find((item) => item.id === focusCardId) : undefined;
    setSnapshot(focused ? { ...dueQuery.data, items: [focused, ...dueQuery.data.items.filter((item) => item !== focused)] } : dueQuery.data);
    setIndex(0);
    setFlipped(false);
    setRevealed(false);
  }, [dueQuery.data, focusCardId, snapshot]);

  useEffect(() => {
    let active = true;
    setRestored(false);
    if (coordinator) {
      void coordinator
        .restore()
        .then((value) => {
          if (active) {
            setPending(value);
            setRestored(true);
          }
        })
        .catch((failure) => {
          if (active) setError(failure);
        });
    }
    return () => {
      active = false;
    };
  }, [coordinator]);

  useEffect(() => {
    if (!pending?.retryAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending?.retryAt]);

  const current: DueCard | undefined = snapshot?.items[index];
  const done = Boolean(snapshot && snapshot.items.length > 0 && index >= snapshot.items.length);
  const unfinished = Boolean(snapshot && snapshot.items.length > 0 && !done);

  const fallback = collectionId ? buildVocabularyCollectionRoute(collectionId) : APP_ROUTES.tabs.vocabulary;

  usePreventRemove((busy || Boolean(pending)) && !allowLeave, ({ data }) => {
    audio.stop();
    leaveAction.current = () => navigation.dispatch(data.action);
    setShowLeave(true);
  });

  useEffect(() => {
    if (allowLeave) leaveAction.current?.();
  }, [allowLeave]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        flipAutoplay.current = false;
      };
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') flipAutoplay.current = false;
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (flipped && current?.audioUrl && audio.canPlay && flipAutoplay.current && !busy && !pending) {
      flipAutoplay.current = false;
      void audio.playOrToggle(current.id, current.audioUrl, current.audioAssetId, true);
    }
  }, [audio.canPlay, audio.playOrToggle, busy, current, flipped, pending]);

  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (failure) {
      if (mounted.current && !(failure instanceof DueReviewBusyError)) {
        setError(failure);
        try {
          setPending((await coordinator?.restore()) ?? null);
        } catch {
          setRestored(false);
        }
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  function reloadBatch() {
    setSnapshot(null);
    setIndex(0);
    setRatings({ AGAIN: 0, HARD: 0, GOOD: 0, EASY: 0 });
    setBatchSeed((s) => s + 1);
  }

  function sendNewReview(intent: PendingDueReview, signal: AbortSignal) {
    submittedHere.current = intent.key;
    return reviewSavedCard(client, intent, signal);
  }

  async function consume(value: PendingDueReview) {
    if ((!value.receipt && !value.blocked) || !coordinator) return;
    void invalidateDueReviewProgress(cache).catch(() => undefined);
    if (!mounted.current) return;
    await coordinator.acknowledge(value.key);
    if (!mounted.current || consumed.current.has(value.key)) return;
    consumed.current.add(value.key);
    setPending(null);
    // The pending journal is shared by all collections. A receipt restored on
    // another visit belongs to the previous round, not the card now on screen.
    if (!value.receipt || submittedHere.current !== value.key
      || current?.id !== value.cardId || current.reviewCount !== value.expectedReviewCount) {
      reloadBatch();
      return;
    }
    setRatings((prev) => ({ ...prev, [value.rating]: prev[value.rating] + 1 }));
    setIndex((prev) => prev + 1);
    setFlipped(false);
    setRevealed(false);
    audio.stop();
  }

  const practiced = usePracticeActivity(current && !busy && !pending && restored ? current.id : undefined);
  const rate = (rating: FlashcardRating) => {
    if (!current || !flipped || pending || !coordinator || !restored) return;
    practiced();
    void run(async () => {
      const result = await coordinator.submit(current, rating, sendNewReview);
      await consume(result);
    });
  };

  const markMastered = () => {
    if (!current || !flipped || pending || !coordinator || !restored) return;
    practiced();
    void run(async () => {
      const result = await coordinator.submit(current, 'EASY', sendNewReview, true);
      await consume(result);
    });
  };

  const skipCard = () => {
    if (!current || busy || pending) return;
    audio.stop();
    setFlipped(false);
    setRevealed(false);
    setIndex((prev) => prev + 1);
  };

  const recover = () => {
    if (!pending || !coordinator) return;
    if (pending.receipt || pending.blocked) {
      void run(() => consume(pending));
      return;
    }
    if (remainingCooldown > 0) return;
    void run(async () => {
      const result = await coordinator.retry((intent, signal) =>
        reviewSavedCard(client, intent, signal),
      );
      await consume(result);
    });
  };

  const toggleFlip = useCallback(() => {
    if (busy || pending || !current) return;
    practiced();
    flipAutoplay.current = !flipped;
    if (!flipped) setRevealed(true);
    audio.stop();
    void Haptics.selectionAsync().catch(() => undefined);
    setFlipped((v) => !v);
    AccessibilityInfo.announceForAccessibility(
      flipped
        ? t('vocabularyFlashcards.a11y.front', { term: current.term })
        : t('vocabularyFlashcards.a11y.back', {
            term: current.term,
            meaning: current.meaningVi ?? current.definitionEn ?? '',
          }),
    );
  }, [audio, busy, current, flipped, pending, practiced, t]);

  const title = collectionName
    ? t('vocabularyDue.scopedTitle', { name: collectionName })
    : t('vocabularyDue.title');

  const totalConfirmed = Object.values(ratings).reduce((a, b) => a + b, 0);
  const rememberedCount = ratings.GOOD + ratings.EASY + ratings.HARD;
  const accuracy = totalConfirmed > 0 ? Math.round((rememberedCount / totalConfirmed) * 100) : null;
  const flowing = fontScale >= 1.5 || height < 620 || Boolean(error || pending);
  const skipped = Math.max(0, index - totalConfirmed);
  const remainingTotal = Math.max(0, (snapshot?.total ?? 0) - (snapshot?.items.length ?? 0)) + skipped;

  const primaryMeaningText = current
    ? i18n.language.startsWith('vi')
      ? current.meaningVi ?? current.definitionEn
      : current.definitionEn ?? current.meaningVi
    : null;
  const secondaryMeaningText = current
    ? i18n.language.startsWith('vi')
      ? current.definitionEn
      : current.meaningVi
    : null;

  const pronunciation = current?.audioUrl ? <Button size="sm" variant="outline"
    loading={audio.currentCardId === current.id && audio.isLoading}
    onPress={() => void audio.playOrToggle(current.id, current.audioUrl, current.audioAssetId)}
    leftIcon={<Icon icon={audio.currentCardId === current.id && audio.isPlaying ? Pause : audio.isForbidden ? VolumeX : Volume2}
      size="inline" tone={audio.isForbidden ? 'warning' : 'primary'} />}>
    {t('vocabularyPractice.playAudio')}
  </Button> : null;

  return (
    <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
      <StudySessionHeader
        backLabel={t('lexicon.back')}
        title={title}
        onBack={() => {
          audio.stop();
          if (router.canGoBack()) router.back();
          else router.replace(fallback);
        }}
      />

      {pending ? (
        <View className="gap-2">
          <AlertBanner
            tone="warning"
            message={t(
              pending.receipt
                ? 'vocabularyDue.receiptFound'
                : pending.blocked
                  ? 'vocabularyDue.rejectionFound'
                  : 'vocabularyDue.pendingFound',
            )}
          />
          <Button
            loading={busy}
            disabled={!pending.receipt && !pending.blocked && remainingCooldown > 0}
            onPress={recover}
          >
            {t(
              pending.receipt
                ? 'vocabularyDue.acceptReceipt'
                : pending.blocked
                  ? 'vocabularyDue.dismissRejected'
                  : remainingCooldown > 0
                    ? 'lexicon.retryIn'
                    : 'vocabularyDue.recover',
              { seconds: remainingCooldown },
            )}
          </Button>
        </View>
      ) : null}

      {error && !pending ? <AlertBanner tone="error" message={t(studyErrorKey(error))} /> : null}

      {dueQuery.isPending && !snapshot ? (
        <StudyLoading />
      ) : dueQuery.isError && !snapshot ? (
        <StudyFailure error={dueQuery.error} onRetry={() => void dueQuery.refetch()} />
      ) : snapshot && snapshot.items.length === 0 ? (
        <View className="flex-1 justify-center gap-4">
          <EmptyState
            icon={<Mascot mood="celebrate" size="sm" />}
            title={t('vocabularyDue.emptyTitle')}
            message={t('vocabularyDue.emptyMessage')}
            action={<Button onPress={() => router.dismissTo(fallback)}>{t('vocabularyDue.backToNotebook')}</Button>}
          />
        </View>
      ) : done ? (
        <ScrollView className="min-h-0 flex-1" contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 24 }}>
          <View className="items-center gap-3 rounded-lg border border-border bg-surface p-5">
            <Mascot mood="celebrate" size="sm" />
            {accuracy !== null ? <ProgressRing
              value={accuracy}
              size={88}
              tone="success"
              accessibilityLabel={t('vocabularyDue.summaryTitle')}
            /> : null}
            <Text variant="h2" className="text-center" accessibilityRole="header">
              {t('vocabularyDue.summaryTitle')}
            </Text>
            <Text variant="caption" className="text-center text-muted-foreground">
              {t('vocabularyDue.summaryCount', { count: totalConfirmed })}
            </Text>
          </View>

          <View className="rounded-lg border border-border bg-surface px-4 py-2">
            {FLASHCARD_RATINGS.map((rating) => (
              <View key={rating} className="flex-row justify-between border-b border-border py-2.5 last:border-b-0">
                <Text className="font-medium">{t(`vocabularyFlashcards.ratings.${rating}`)}</Text>
                <Text numeric className="font-semibold">
                  {ratings[rating]}
                </Text>
              </View>
            ))}
          </View>

          {remainingTotal > 0 ? (
            <Button onPress={reloadBatch}>
              {t('vocabularyDue.continueNextBatch', { count: remainingTotal })}
            </Button>
          ) : null}
          <Button variant={remainingTotal > 0 ? 'outline' : 'default'} onPress={() => router.dismissTo(fallback)}>
            {t('vocabularyDue.backToNotebook')}
          </Button>
        </ScrollView>
      ) : current ? (
        flowing ? (
          <ScrollView className="min-h-0 flex-1" contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
            <StudyProgress
              current={totalConfirmed}
              total={snapshot!.items.length}
              label={t('vocabularyDue.progress', { completed: totalConfirmed, total: snapshot!.items.length })}
            />
            {remainingTotal > 0 ? (
              <Text variant="caption" className="text-muted-foreground">
                {t('vocabularyDue.remainingInQueue', { count: remainingTotal })}
              </Text>
            ) : null}

            {audio.isForbidden ? (
              <AlertBanner
                tone="warning"
                message={t('vocabularyDue.plusMediaNotice')}
                actionLabel={t('vocabularyCollections.upgradeCta')}
                onAction={() => {
                  if (audio.error instanceof ApiError) setUpgradeError(audio.error);
                }}
              />
            ) : null}

            <View className="h-80">
              <FlipCard
                key={current.id}
                cardKey={current.id}
                className="h-80"
                flipped={flipped}
                front={
                  <ScrollView
                    style={{ flex: 1 }}
                    nestedScrollEnabled
                    contentContainerClassName="grow"
                  >
                    <Pressable
                      testID="due-front-surface"
                      onPress={toggleFlip}
                      className="flex-1 items-center justify-center gap-3 p-4"
                    >
                      <SrsStateBadge state={current.srsState} />
                      {current.imageUrl ? (
                        <AuthImage
                          uri={coreMediaUrl(current.imageUrl)}
                          cacheKey={`saved-image:${current.id}:${current.imageAssetId}`}
                          cachePolicy="memory-disk"
                          transition={0}
                          fallbackVariant="cover"
                          compactFallback
                          contentFit="contain"
                          className="rounded-md"
                          style={{ width: 88, height: 88 }}
                        />
                      ) : null}
                      <View className="flex-row flex-wrap items-center justify-center gap-2">
                        <Text variant="display" className="text-center">
                          {current.term}
                        </Text>
                        {current.partOfSpeech ? <PartOfSpeechBadge pos={current.partOfSpeech} /> : null}
                      </View>
                      {current.ipa ? (
                        <Text variant="caption" className="text-muted-foreground">
                          {current.ipa}
                        </Text>
                      ) : null}
                      {pronunciation}
                    </Pressable>
                  </ScrollView>
                }
                back={
                  revealed ? (
                    <ScrollView
                      style={{ flex: 1 }}
                      nestedScrollEnabled
                      contentContainerClassName="grow"
                    >
                      <Pressable
                        testID="due-back-surface"
                        onPress={toggleFlip}
                        className="flex-1 justify-center gap-3 p-4"
                      >
                        <View className="items-center gap-1">
                          <SrsStateBadge state={current.srsState} />
                          {current.imageUrl ? <AuthImage uri={coreMediaUrl(current.imageUrl)}
                            cacheKey={`saved-image:${current.id}:${current.imageAssetId}`}
                            cachePolicy="memory-disk" transition={0}
                            fallbackVariant="cover" compactFallback contentFit="contain" className="h-12 w-12 rounded-md" /> : null}
                          <Text variant="h2" className="text-center">
                            {current.term}
                          </Text>
                          {current.ipa ? (
                            <Text variant="caption" className="text-muted-foreground">
                              {current.ipa}
                            </Text>
                          ) : null}
                          <PartOfSpeechBadge pos={current.partOfSpeech} />
                          {pronunciation}
                        </View>
                        <View className="gap-1 border-t border-border pt-3">
                          {primaryMeaningText ? (
                            <Text variant="h2" className="font-bold">
                              {primaryMeaningText}
                            </Text>
                          ) : null}
                          {secondaryMeaningText && secondaryMeaningText !== primaryMeaningText ? (
                            <Text className="text-sm text-muted-foreground">{secondaryMeaningText}</Text>
                          ) : null}
                        </View>
                        {current.contextSentence ? (
                          <View className="gap-1 rounded-xl bg-surface px-3 py-2.5">
                            <Text className="text-sm font-medium">{current.contextSentence}</Text>
                            {current.contextTranslationVi ? (
                              <Text variant="caption" className="text-muted-foreground">
                                {current.contextTranslationVi}
                              </Text>
                            ) : null}
                          </View>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="self-end"
                          leftIcon={<Icon icon={BookOpen} size="inline" tone="muted" />}
                          onPress={() => {
                            audio.stop();
                            router.push(buildLexiconSearchRoute(current.term));
                          }}
                        >
                          {t('vocabularyCollections.actionDictionary')}
                        </Button>
                      </Pressable>
                    </ScrollView>
                  ) : null
                }
              />
            </View>

            <Button
              variant="ghost"
              size="sm"
              fullWidth
              className="min-h-11"
              accessibilityLabel={t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}
              disabled={busy || Boolean(pending)}
              leftIcon={<Icon icon={RotateCcw} size="inline" tone="muted" />}
              onPress={toggleFlip}
            >
              <Text className="px-1 text-sm font-medium text-muted-foreground" numberOfLines={1}>
                {t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}
              </Text>
            </Button>

            <View style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
              {flipped ? (
                <SrsRatingBar
                  previews={current.intervalPreviews}
                  disabled={busy || Boolean(pending) || !restored}
                  flowing
                  onRate={rate}
                  onSkip={skipCard}
                  onMarkMastered={markMastered}
                />
              ) : (
                <Text className="text-center" variant="caption">
                  {t('vocabularyFlashcards.recallFirst')}
                </Text>
              )}
            </View>
          </ScrollView>
        ) : (
        <View className="min-h-0 flex-1 gap-3">
          <StudyProgress
            current={totalConfirmed}
            total={snapshot!.items.length}
            label={t('vocabularyDue.progress', { completed: totalConfirmed, total: snapshot!.items.length })}
          />
          {remainingTotal > 0 ? (
            <Text variant="caption" className="text-muted-foreground">
              {t('vocabularyDue.remainingInQueue', { count: remainingTotal })}
            </Text>
          ) : null}

          {audio.isForbidden ? (
            <AlertBanner
              tone="warning"
              message={t('vocabularyDue.plusMediaNotice')}
              actionLabel={t('vocabularyCollections.upgradeCta')}
              onAction={() => {
                if (audio.error instanceof ApiError) setUpgradeError(audio.error);
              }}
            />
          ) : null}

          <View className="min-h-0 flex-1 justify-center">
            <FlipCard
              key={current.id}
              cardKey={current.id}
              className="h-auto min-h-0 flex-1 max-h-[440px]"
              flipped={flipped}
              front={
                <ScrollView
                  style={{ flex: 1 }}
                  nestedScrollEnabled
                  contentContainerClassName="grow"
                >
                  <Pressable
                    testID="due-front-surface"
                    onPress={toggleFlip}
                    className="flex-1 items-center justify-center gap-3 p-4"
                  >
                    <SrsStateBadge state={current.srsState} />
                    {current.imageUrl ? (
                      <AuthImage
                        uri={coreMediaUrl(current.imageUrl)}
                        cacheKey={`saved-image:${current.id}:${current.imageAssetId}`}
                        cachePolicy="memory-disk"
                        transition={0}
                        fallbackVariant="cover"
                        compactFallback
                        contentFit="contain"
                        className="rounded-md"
                        style={{ width: 88, height: 88 }}
                      />
                    ) : null}
                    <View className="flex-row flex-wrap items-center justify-center gap-2">
                      <Text variant="display" className="text-center">
                        {current.term}
                      </Text>
                      {current.partOfSpeech ? <PartOfSpeechBadge pos={current.partOfSpeech} /> : null}
                    </View>
                    {current.ipa ? (
                      <Text variant="caption" className="text-muted-foreground">
                        {current.ipa}
                      </Text>
                    ) : null}
                    {pronunciation}
                  </Pressable>
                </ScrollView>
              }
              back={
                revealed ? (
                  <ScrollView
                    style={{ flex: 1 }}
                    nestedScrollEnabled
                    contentContainerClassName="grow"
                  >
                    <Pressable
                      testID="due-back-surface"
                      onPress={toggleFlip}
                      className="flex-1 justify-center gap-3 p-4"
                    >
                      <View className="items-center gap-1">
                        <SrsStateBadge state={current.srsState} />
                        {current.imageUrl ? <AuthImage uri={coreMediaUrl(current.imageUrl)}
                          cacheKey={`saved-image:${current.id}:${current.imageAssetId}`}
                          cachePolicy="memory-disk" transition={0}
                          fallbackVariant="cover" compactFallback contentFit="contain" className="h-12 w-12 rounded-md" /> : null}
                        <Text variant="h2" className="text-center">
                          {current.term}
                        </Text>
                        {current.ipa ? (
                          <Text variant="caption" className="text-muted-foreground">
                            {current.ipa}
                          </Text>
                        ) : null}
                        <PartOfSpeechBadge pos={current.partOfSpeech} />
                        {pronunciation}
                      </View>
                      <View className="gap-1 border-t border-border pt-3">
                        {primaryMeaningText ? (
                          <Text variant="h2" className="font-bold">
                            {primaryMeaningText}
                          </Text>
                        ) : null}
                        {secondaryMeaningText && secondaryMeaningText !== primaryMeaningText ? (
                          <Text className="text-sm text-muted-foreground">{secondaryMeaningText}</Text>
                        ) : null}
                      </View>
                      {current.contextSentence ? (
                        <View className="gap-1 rounded-xl bg-surface px-3 py-2.5">
                          <Text className="text-sm font-medium">{current.contextSentence}</Text>
                          {current.contextTranslationVi ? (
                            <Text variant="caption" className="text-muted-foreground">
                              {current.contextTranslationVi}
                            </Text>
                          ) : null}
                        </View>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="self-end"
                        leftIcon={<Icon icon={BookOpen} size="inline" tone="muted" />}
                        onPress={() => {
                          audio.stop();
                          router.push(buildLexiconSearchRoute(current.term));
                        }}
                      >
                        {t('vocabularyCollections.actionDictionary')}
                      </Button>
                    </Pressable>
                  </ScrollView>
                ) : null
              }
            />
          </View>

          <Button
            variant="ghost"
            size="sm"
            fullWidth
            className="min-h-11"
            accessibilityLabel={t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}
            disabled={busy || Boolean(pending)}
            leftIcon={<Icon icon={RotateCcw} size="inline" tone="muted" />}
            onPress={toggleFlip}
          >
            <Text className="px-1 text-sm font-medium text-muted-foreground" numberOfLines={1}>
              {t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}
            </Text>
          </Button>

          <View className="min-h-[82px] justify-center" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
            {flipped ? (
              <SrsRatingBar
                previews={current.intervalPreviews}
                disabled={busy || Boolean(pending) || !restored}
                flowing={false}
                onRate={rate}
                onSkip={skipCard}
                onMarkMastered={markMastered}
              />
            ) : (
              <Text className="text-center" variant="caption">
                {t('vocabularyFlashcards.recallFirst')}
              </Text>
            )}
          </View>
        </View>
        )
      ) : null}

      <Dialog
        open={showLeave}
        onClose={() => setShowLeave(false)}
        title={t('vocabularyDue.leaveTitle')}
        footer={
          <View className="gap-2">
            <Button onPress={() => setShowLeave(false)}>{t('vocabularyDue.keepStudying')}</Button>
            <Button
              variant="outline"
              onPress={() => {
                setShowLeave(false);
                setAllowLeave(true);
              }}
            >
              {t('vocabularyDue.leave')}
            </Button>
          </View>
        }
      >
        <Text>{t(pending || busy ? 'vocabularyDue.leavePending' : 'vocabularyDue.leaveBody')}</Text>
      </Dialog>

      <UpgradePromptSheet
        open={upgradeError !== null}
        onClose={() => setUpgradeError(null)}
        error={upgradeError}
      />
    </Screen>
  );
}
