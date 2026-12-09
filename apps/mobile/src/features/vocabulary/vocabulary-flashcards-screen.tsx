import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { RotateCcw } from 'lucide-react-native';
import { useApiClient } from '@/api/api-provider';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Input } from '@/components/ui/input';
import { Screen } from '@/components/ui/screen';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { Dialog } from '@/components/ui/dialog';
import { AlertBanner } from '@/components/ui/alert-banner';
import { StudyProgress } from '@/components/study/study-progress';
import { FlipCard } from '@/components/study/flip-card';
import { StudySessionHeader } from '@/components/study/study-session-header';
import { Mascot } from '@/components/ui/mascot';
import { EmptyState } from '@/components/states/empty-state';
import { getMobileEnv } from '@/config/env';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { useRetryCooldown } from '@/features/lexicon/use-retry-cooldown';
import { APP_ROUTES, buildVocabularyEntryRoute, buildVocabularyPackRoute, buildVocabularyUnitRoute } from '@/navigation/routes';
import { getFlashcards, postFlashcardReview } from './flashcard-api';
import { invalidateFlashcardProgress } from './flashcard-invalidation';
import { getFlashcardCoordinator } from './flashcard-pending-store';
import { ReviewBusyError, type PendingReview } from './flashcard-review-coordinator';
import { asStudyEntry, deckAvailableCount, FLASHCARD_RATINGS, type FlashcardDeck, type FlashcardItem, type FlashcardRating, type FlashcardScope } from './flashcard-types';
import { packTitle, primaryMeaning, studyErrorKey } from './study-presentation';
import { useVocabularyPack, useVocabularyUnit } from './study-queries';
import { useStudyAccess } from './use-study-access';
import { useVocabularyAudio } from './use-vocabulary-audio';
import { FlashcardAnswer, FlashcardWord } from './components/flashcard-content';
import { StudyAccessBlocked, StudyFailure, StudyLoading } from './components/study-shared';

export function VocabularyFlashcardsScreen({ packId, unitId, initialScope = 'DUE_AND_NEW', initialLimit = 30 }: {
  packId: string | null; unitId: string | null; initialScope?: FlashcardScope; initialLimit?: number;
}) {
  const { t, i18n } = useTranslation('mobile'), client = useApiClient(), cache = useQueryClient(), router = useRouter(), navigation = useNavigation(), insets = useSafeAreaInsets();
  const { fontScale, height } = useWindowDimensions();
  const gate = useOptionalLearnerGate(), learnerId = gate?.status === 'ready' ? gate.me.id : null;
  const coordinator = useMemo(() => learnerId ? getFlashcardCoordinator(learnerId, getMobileEnv().coreApiUrl) : null, [learnerId]);
  const unit = useVocabularyUnit(unitId), pack = useVocabularyPack(packId ?? unit.data?.packId ?? null);
  const access = useStudyAccess(unitId ? unit.data : pack.data?.pack);
  const [scope, setScope] = useState<FlashcardScope>(initialScope), [limitText, setLimitText] = useState(String(initialLimit));
  const draftLimit = /^\d+$/.test(limitText) ? Number(limitText) : 0, validLimit = draftLimit >= 1 && draftLimit <= 200;
  const [limit, setLimit] = useState(initialLimit);
  const limitConfirmed = validLimit && draftLimit === limit;
  useEffect(() => {
    if (!validLimit || draftLimit === limit) return;
    const timer = setTimeout(() => setLimit(draftLimit), 350);
    return () => clearTimeout(timer);
  }, [draftLimit, limit, validLimit]);
  const confirmLimit = () => { if (validLimit) setLimit(draftLimit); };
  const [snapshot, setSnapshot] = useState<FlashcardDeck | null>(null), [index, setIndex] = useState(0), [flipped, setFlipped] = useState(false);
  const [offset, setOffset] = useState(0);
  const [ratings, setRatings] = useState<Record<FlashcardRating, number>>({ AGAIN: 0, HARD: 0, GOOD: 0, EASY: 0 });
  const [pending, setPending] = useState<PendingReview | null>(null), [restored, setRestored] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<unknown>(null), [notice, setNotice] = useState(false);
  const [showLeave, setShowLeave] = useState(false), [allowLeave, setAllowLeave] = useState(false), [now, setNow] = useState(Date.now());
  const [stopSignal, setStopSignal] = useState(0);
  const [recoveryNotice, setRecoveryNotice] = useState<'receiptAccepted' | 'rejectionCleared' | null>(null);
  const [restoreFailed, setRestoreFailed] = useState(false);
  const busyRef = useRef(false), mounted = useRef(true), consumed = useRef(new Set<string>()), leaveAction = useRef<(() => void) | null>(null);
  const cooldown = useRetryCooldown(error), remainingCooldown = Math.max(cooldown, Math.ceil(((pending?.retryAt ?? 0) - now) / 1000));
  const input = { ...(unitId ? { unitId } : { packId: packId! }), scope, limit };
  const deck = useQuery({ queryKey: queryKeys.vocabulary.flashcardDeck(input), enabled: Boolean(unitId || packId) && limit >= 1 && limit <= 200 && Boolean(unitId ? unit.data : pack.data) && !access.blocked && !snapshot,
    queryFn: ({ signal }) => getFlashcards(client, input, signal), retry: false });
  const remaining = (snapshot?.items.length ?? 0) - index;
  const current = snapshot?.items[index + offset], done = Boolean(snapshot && index >= snapshot.items.length), unfinished = Boolean(snapshot && !done);
  const browse = useCallback((direction: -1 | 1) => {
    if (pending || busyRef.current || remaining < 2 || access.blocked) return;
    setOffset(previous => (previous + direction + remaining) % remaining);
    setFlipped(false);
  }, [access.blocked, pending, remaining]);
  const fallback = unitId ? buildVocabularyUnitRoute(unitId) : packId ? buildVocabularyPackRoute(packId) : APP_ROUTES.tabs.vocabulary;
  usePreventRemove(unfinished && !allowLeave, ({ data }) => { setStopSignal(value => value + 1); leaveAction.current = () => navigation.dispatch(data.action); setShowLeave(true); });
  useEffect(() => { if (allowLeave) leaveAction.current?.(); }, [allowLeave]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true; setRestored(false); setRestoreFailed(false);
    if (coordinator) void coordinator.restore().then(value => { if (active) { setPending(value); setRestored(true); } }).catch(value => { if (active) { setRestoreFailed(true); setError(value); } });
    return () => { active = false; };
  }, [coordinator]);
  useEffect(() => {
    if (!pending?.retryAt) return;
    setNow(Date.now()); const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending?.retryAt]);
  async function run(work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(null);
    try { await work(); } catch (failure) {
      if (mounted.current && !(failure instanceof ReviewBusyError)) {
        setError(failure);
        try { setPending(await coordinator?.restore() ?? null); } catch { setRestored(false); setRestoreFailed(true); }
      }
    } finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  }
  async function consume(value: PendingReview) {
    if (!value.receipt || !coordinator) return;
    void invalidateFlashcardProgress(cache, value.packId, value.unitId).catch(() => undefined);
    if (!mounted.current) return; // A remounted screen recovers the durable receipt.
    await coordinator.acknowledge(value.key);
    if (!mounted.current || consumed.current.has(value.key)) return;
    consumed.current.add(value.key); setPending(null);
    setRatings(previous => ({ ...previous, [value.rating]: previous[value.rating] + 1 }));
    setSnapshot(previous => {
      if (!previous) return previous;
      const reviewed = previous.items.findIndex((item, position) => position >= index && item.entryId === value.entryId);
      if (reviewed <= index) return previous;
      const items = [...previous.items];
      const [item] = items.splice(reviewed, 1);
      items.splice(index, 0, item);
      return { ...previous, items };
    });
    setIndex(previous => previous + 1); setOffset(0); setFlipped(false);
  }
  const rate = (rating: FlashcardRating) => {
    if (!current || !flipped || pending || !coordinator || !restored || access.blocked) return;
    void run(async () => { const result = await coordinator.submit(current, snapshot!.packId, rating, (intent, signal) => postFlashcardReview(client, intent, signal)); await consume(result); });
  };
  const retry = () => { if (!coordinator || remainingCooldown > 0 || access.blocked) return; void run(async () => consume(await coordinator.retry((intent, signal) => postFlashcardReview(client, intent, signal)))); };
  // A known outcome does not require the old content to remain visible or accessible.
  // An uncertain outcome can never be discarded through this path.
  const settleKnownReview = () => {
    if (!coordinator || !pending || !(pending.receipt || pending.blocked)) return;
    void run(async () => {
      await coordinator.acknowledge(pending.key);
      setPending(null); setRecoveryNotice(pending.receipt ? 'receiptAccepted' : 'rejectionCleared');
      void invalidateFlashcardProgress(cache, pending.packId, pending.unitId).catch(() => undefined);
    });
  };
  const recover = () => {
    if (!pending || !coordinator || remainingCooldown > 0) return;
    void run(async () => {
      // Replay only the durable tuple. Missing/hidden content must not prevent
      // learning whether this request committed or was definitively rejected.
      const result = await coordinator.retry((intent, signal) => postFlashcardReview(client, intent, signal));
      await coordinator.acknowledge(result.key);
      setPending(null); setRecoveryNotice('receiptAccepted');
      void invalidateFlashcardProgress(cache, result.packId, result.unitId).catch(() => undefined);
    });
  };
  const reloadRejected = () => {
    if (!pending?.blocked || !coordinator || access.blocked) return;
    void run(async () => {
      const fresh = await getFlashcards(client, { unitId: pending.unitId, scope: 'ALL', limit: 200 });
      const card = fresh.items.find(item => item.entryId === pending.entryId);
      if (!card) throw new ApiError({ kind: 'notFound', status: 404 });
      await coordinator.acknowledge(pending.key);
      setSnapshot(previous => previous ? { ...previous, items: previous.items.map(item => item.entryId === card.entryId ? card : item) } : { ...fresh, items: [card] });
      setPending(null); setFlipped(false); setNotice(true);
      void invalidateFlashcardProgress(cache, pending.packId, pending.unitId).catch(() => undefined);
    });
  };
  // Only a definitive 400/404/422 rejection may end the queue without a fresh deck.
  // Keep unknown outcomes and 409 recovery on their existing, stricter paths.
  const endRejectedSession = () => {
    if (pending?.blocked !== 'REJECTED' || !coordinator) return;
    void run(async () => {
      await coordinator.acknowledge(pending.key);
      if (!mounted.current) return;
      setPending(null); setFlipped(false); setRecoveryNotice('rejectionCleared');
      setIndex(snapshot?.items.length ?? 0);
      void invalidateFlashcardProgress(cache, pending.packId, pending.unitId).catch(() => undefined);
    });
  };
  const restorePending = () => {
    if (!coordinator) return;
    void run(async () => {
      const value = await coordinator.restore();
      if (!mounted.current) return;
      setPending(value); setRestored(true); setRestoreFailed(false);
    });
  };
  function startNew() { setSnapshot(null); setIndex(0); setOffset(0); setFlipped(false); setRatings({ AGAIN: 0, HARD: 0, GOOD: 0, EASY: 0 }); setError(null); setNotice(false); setRecoveryNotice(null); void deck.refetch(); }
  const back = () => { if (router.canGoBack()) router.back(); else router.replace(fallback); };
  const title = unitId ? unit.data?.title : pack.data ? packTitle(pack.data.pack, i18n.language) : '';
  const contextError = unitId ? unit.error : pack.error;
  const errorKey = pending?.blocked === 'STALE_REVISION' ? 'vocabularyFlashcards.errors.stale' : pending?.blocked === 'IDEMPOTENCY_CONFLICT' ? 'vocabularyFlashcards.errors.conflict'
    : pending?.blocked ? 'vocabularyFlashcards.errors.rejected' : error instanceof ApiError && error.status === 401 ? 'vocabularyFlashcards.errors.auth'
      : error instanceof ApiError && error.status === 403 ? 'vocabularyFlashcards.errors.access' : pending ? 'vocabularyFlashcards.errors.uncertain' : error instanceof ApiError ? studyErrorKey(error) : 'vocabularyFlashcards.errors.storage';
  const recoveryPanel = pending && !(snapshot && pending.blocked === 'REJECTED') ? <View className="gap-3"><AlertBanner message={t(pending.receipt ? 'vocabularyFlashcards.receiptFound' : pending.blocked ? 'vocabularyFlashcards.rejectionFound' : 'vocabularyFlashcards.pendingFound')} />
    <Button loading={busy} disabled={!pending.receipt && !pending.blocked && remainingCooldown > 0} onPress={pending.receipt || pending.blocked ? settleKnownReview : recover}>{t(pending.receipt ? 'vocabularyFlashcards.acceptReceipt' : pending.blocked ? 'vocabularyFlashcards.dismissRejected' : remainingCooldown > 0 ? 'lexicon.retryIn' : 'vocabularyFlashcards.recover', { seconds: remainingCooldown })}</Button></View> : null;
  const flowingStudy = fontScale >= 1.5 || height < 620 || Boolean(error || pending);
  const toggleFlipped = useCallback(() => {
    if (!busy && !pending) setFlipped(value => !value);
  }, [busy, pending]);
  const rejectedExit = pending?.blocked === 'REJECTED' && snapshot ? <Button variant="outline" labelClassName="shrink" loading={busy} onPress={endRejectedSession}>{t('vocabularyFlashcards.endRejectedSession')}</Button> : null;
  return <Screen scroll={false} contentWidth="reading" contentClassName="gap-3">
    <StudySessionHeader backLabel={t('lexicon.back')} title={title} onBack={back} />
    {restoreFailed ? <View className="gap-2"><AlertBanner message={t('vocabularyFlashcards.errors.storage')} /><Button variant="outline" labelClassName="shrink" loading={busy} onPress={restorePending}>{t('vocabularyFlashcards.restorePending')}</Button></View> : null}
    {!(unitId || packId) || contextError ? <ScrollView contentContainerStyle={{ gap: 12 }}>{recoveryPanel}{rejectedExit}<StudyFailure invalid={!(unitId || packId)} error={contextError} onRetry={() => void (unitId ? unit.refetch() : pack.refetch())} /></ScrollView>
      : access.blocked ? <ScrollView contentContainerStyle={{ gap: 12 }}>{recoveryPanel}{rejectedExit}<StudyAccessBlocked access={access} /></ScrollView> : !(unitId ? unit.data : pack.data) ? <StudyLoading />
        : done ? <ScrollView contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 16 }}>
          <View className="flex-row items-center gap-3"><Mascot mood="celebrate" size="sm" /><Text variant="h2" className="flex-1" accessibilityRole="header">{t('vocabularyFlashcards.summaryTitle')}</Text></View><Text>{t('vocabularyFlashcards.summaryCount', { count: Object.values(ratings).reduce((a, b) => a + b, 0) })}</Text>
          {recoveryNotice === 'rejectionCleared' ? <Text accessibilityLiveRegion="polite">{t('vocabularyFlashcards.rejectedSessionEnded')}</Text> : null}
          {FLASHCARD_RATINGS.map(rating => <View key={rating} className="flex-row justify-between border-b border-border py-2"><Text>{t(`vocabularyFlashcards.ratings.${rating}`)}</Text><Text>{ratings[rating]}</Text></View>)}
          <Text variant="caption">{t('vocabularyFlashcards.summaryNote')}</Text><Button onPress={startNew}>{t('vocabularyFlashcards.newSession')}</Button><Button variant="outline" onPress={() => router.dismissTo(fallback)}>{t('vocabularyFlashcards.backToContent')}</Button>
        </ScrollView> : current ? <StudyLayout flowing={flowingStudy} resetKey={`${current.entryId}:${Boolean(error || pending)}`}>
          <StudyProgress current={index} total={snapshot!.items.length}
            label={t('vocabularyFlashcards.sessionProgress', { completed: index, total: snapshot!.items.length })} />
          {notice ? <Text variant="caption" accessibilityLiveRegion="polite">{t('vocabularyFlashcards.reloaded')}</Text> : null}
          {error || pending ? <View className="gap-2"><AlertBanner message={t(errorKey)} />{pending ? <Button variant="outline" size="sm" labelClassName="shrink" loading={busy} disabled={remainingCooldown > 0} onPress={pending.blocked ? reloadRejected : retry}>{pending.blocked ? t('vocabularyFlashcards.reload') : remainingCooldown > 0 ? t('lexicon.retryIn', { seconds: remainingCooldown }) : t('vocabularyFlashcards.retrySame')}</Button> : null}{rejectedExit}</View> : null}
          <FlashcardFace key={`${current.entryId}:${current.reviewCount}`} item={current} position={index + offset + 1} total={snapshot!.items.length} flipped={flipped} onFlip={toggleFlipped} onSwipe={browse} allowed={!access.blocked} disabled={busy || Boolean(pending)} stopSignal={stopSignal} flowing={flowingStudy} />
          <View className={flowingStudy ? undefined : 'min-h-[124px] justify-center'}>
          {flipped ? <View className="flex-row flex-wrap gap-2 pt-1">{FLASHCARD_RATINGS.map(rating => <Button key={rating} variant={rating === 'GOOD' ? 'default' : 'outline'} className="min-h-14" labelClassName="shrink" style={{ width: flowingStudy ? '100%' : '48%', flexGrow: 1 }} disabled={busy || Boolean(pending) || !restored} onPress={() => rate(rating)} accessibilityLabel={`${t(`vocabularyFlashcards.ratings.${rating}`)}, ${t('vocabularyFlashcards.interval', { days: current.intervalPreviews[rating].intervalDays, count: current.intervalPreviews[rating].intervalDays })}`}>
            {`${t(`vocabularyFlashcards.ratings.${rating}`)} · ${t('vocabularyFlashcards.interval', { days: current.intervalPreviews[rating].intervalDays, count: current.intervalPreviews[rating].intervalDays })}`}
          </Button>)}</View> : <Text className="text-center" variant="caption">{t('vocabularyFlashcards.recallFirst')}</Text>}
          </View>
        </StudyLayout> : <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: insets.bottom + 20 }}>
          <View className="flex-row items-center gap-3"><Text variant="h2" className="flex-1" accessibilityRole="header">{t('vocabularyFlashcards.title')}</Text><Mascot mood="flashcards" size="sm" /></View>
          {recoveryPanel}
          {recoveryNotice ? <Text accessibilityLiveRegion="polite">{t(`vocabularyFlashcards.${recoveryNotice}`)}</Text> : null}
          <SegmentedControl value={scope} onValueChange={setScope} accessibilityLabel={t('vocabularyFlashcards.scopeLabel')} options={([{ value: 'DUE_AND_NEW', label: t('vocabularyFlashcards.dueNew') }, { value: 'ALL', label: t('vocabularyFlashcards.all') }] as const)} />
          <Text variant="caption">{t(scope === 'ALL' ? 'vocabularyFlashcards.allHelp' : 'vocabularyFlashcards.dueHelp')}</Text>
          <Input label={t('vocabularyFlashcards.limitLabel')} value={limitText} onChangeText={setLimitText} onBlur={confirmLimit} onSubmitEditing={confirmLimit} keyboardType="number-pad" returnKeyType="done" maxLength={3} error={!validLimit ? t('vocabularyFlashcards.limitError') : undefined} helperText={t('vocabularyFlashcards.limitHelp')} />
          {deck.isPending ? <StudyLoading /> : deck.error ? <StudyFailure error={deck.error} onRetry={() => void deck.refetch()} /> : deck.data ? <View className="gap-3">
            <Text>{t('vocabularyFlashcards.available', { count: deckAvailableCount(deck.data) })}</Text><Text variant="caption">{t('vocabularyFlashcards.counts', { due: deck.data.counts.dueCount, fresh: deck.data.counts.newCount, learning: deck.data.counts.learningCount, mastered: deck.data.counts.masteredCount })}</Text>
            {!deck.data.items.length ? <EmptyState title={t('vocabularyFlashcards.empty')} message={t('vocabularyFlashcards.emptyHelp')} /> : <Button disabled={!limitConfirmed || !restored || Boolean(pending) || busy || deck.isFetching} onPress={() => { if (!deck.data || !limitConfirmed || deck.isFetching || busyRef.current || pending || !restored) return; setSnapshot({ ...deck.data, items: [...deck.data.items] }); setIndex(0); setFlipped(false); }}>{t('vocabularyFlashcards.start', { count: deck.data.items.length })}</Button>}
          </View> : null}
          {error && !restoreFailed ? <AlertBanner message={t(errorKey)} /> : null}
        </KeyboardAwareScrollView>}
    <Dialog open={showLeave} onClose={() => setShowLeave(false)} title={t('vocabularyFlashcards.leaveTitle')} footer={<View className="gap-2"><Button onPress={() => setShowLeave(false)}>{t('vocabularyFlashcards.keepStudying')}</Button><Button variant="outline" onPress={() => { setShowLeave(false); setAllowLeave(true); }}>{t('vocabularyFlashcards.leave')}</Button></View>}>
      <Text>{t(pending || busy ? 'vocabularyFlashcards.leavePending' : 'vocabularyFlashcards.leaveHelp')}</Text>
    </Dialog>
  </Screen>;
}

function StudyLayout({ flowing, resetKey, children }: import('react').PropsWithChildren<{ flowing: boolean; resetKey: string }>) {
  const scroll = useRef<ScrollView>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => scroll.current?.scrollTo({ y: 0, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [flowing, resetKey]);
  return flowing ? <ScrollView ref={scroll} contentContainerStyle={{ gap: 8, paddingBottom: 16 }}>{children}</ScrollView> : <>{children}</>;
}

function FlashcardFace({ item, position, total, flipped, onFlip, onSwipe, allowed, disabled, stopSignal, flowing }: {
  item: FlashcardItem; position: number; total: number; flipped: boolean; onFlip: () => void; onSwipe: (direction: -1 | 1) => void; allowed: boolean; disabled: boolean; stopSignal: number; flowing: boolean;
}) {
  const { t, i18n } = useTranslation('mobile'), entry = useMemo(() => asStudyEntry(item), [item]), audio = useVocabularyAudio(entry, allowed);
  const router = useRouter();
  const senseIndex = entry.content.senses.findIndex(value => primaryMeaning(value, i18n.language));
  const sense = entry.content.senses[senseIndex];
  const meaning = primaryMeaning(sense, i18n.language);
  const cooldown = useRetryCooldown(audio.error);
  const [revealed, setRevealed] = useState(flipped);
  const flipAutoplay = useRef(false);
  useEffect(() => {
    if (flipped && !disabled && audio.canPlay && flipAutoplay.current) {
      flipAutoplay.current = false;
      void audio.playPronunciation();
    }
  }, [flipped, disabled, audio.canPlay, audio.playPronunciation]);
  useFocusEffect(useCallback(() => () => { flipAutoplay.current = false; }, []));
  useEffect(() => {
    if (!allowed || stopSignal) flipAutoplay.current = false;
    const listener = AppState.addEventListener('change', state => { if (state !== 'active') flipAutoplay.current = false; });
    return () => listener.remove();
  }, [allowed, stopSignal]);
  const announced = useRef<string | null>(null);
  useEffect(() => {
    const identity = `${item.entryId}:${position}`;
    if (!allowed || announced.current === identity) return;
    announced.current = identity;
    AccessibilityInfo.announceForAccessibility(t('vocabularyFlashcards.a11y.newCard', { position, total, term: item.term }));
  }, [allowed, item.entryId, item.term, position, t, total]);
  useEffect(() => { audio.stop(); }, [audio.stop, stopSignal]);
  useEffect(() => () => audio.stop(), [audio.stop]);
  useEffect(() => {
    if (audio.error) AccessibilityInfo.announceForAccessibility(t('vocabularyStudy.audioError'));
  }, [audio.error, t]);
  const flip = useCallback(() => {
    if (disabled || !allowed) return;
    flipAutoplay.current = !flipped;
    if (!flipped) setRevealed(true);
    audio.stop();
    void Haptics.selectionAsync().catch(() => undefined);
    onFlip();
    const announcement = flipped
      ? t('vocabularyFlashcards.a11y.front', { term: entry.term })
      : t('vocabularyFlashcards.a11y.back', { term: entry.term, meaning });
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [allowed, audio.stop, disabled, entry.term, flipped, meaning, onFlip, t]);
  const locked = disabled || !allowed;
  const wordProps = { entry, pos: sense?.pos, audio, audioDisabled: locked || cooldown > 0, disabled: locked, onFlip: flip };
  return <View className={flowing ? 'gap-2' : 'min-h-0 flex-1 gap-2'}>
      <View className={flowing ? 'py-1' : 'min-h-0 flex-1 justify-center py-1'}>
        <FlipCard
          className={flowing ? 'h-96' : 'h-auto min-h-0 flex-1 max-h-[480px]'}
          flipped={flipped}
          disabled={locked}
          onFlip={flip}
          onSwipe={onSwipe}
          front={(
            <ScrollView style={{ flex: 1 }} nestedScrollEnabled keyboardShouldPersistTaps="handled" overScrollMode="never" contentContainerClassName="grow">
              <Pressable testID="flashcard-front-surface" accessible={false} disabled={locked} onPress={flip} className="flex-1 justify-center px-4 py-3">
                <FlashcardWord {...wordProps} flipped={false} />
              </Pressable>
            </ScrollView>
          )}
          back={revealed ? (
            <ScrollView style={{ flex: 1 }} nestedScrollEnabled keyboardShouldPersistTaps="handled" overScrollMode="never" contentContainerClassName="grow">
              <Pressable testID="flashcard-back-surface" accessible={false} disabled={locked} onPress={flip} className="flex-1 justify-center gap-2 p-4">
                <FlashcardWord {...wordProps} flipped />
                <FlashcardAnswer entry={entry} unitId={item.unitId} senseIndex={senseIndex} audio={audio}
                  audioDisabled={wordProps.audioDisabled} disabled={locked} onFlip={flip}
                  onOpenEntry={() => { audio.stop(); router.push(buildVocabularyEntryRoute(item.unitId, entry.id)); }} />
              </Pressable>
            </ScrollView>
          ) : null}
        />
      </View>
    <Button variant="ghost" size="sm" className="min-h-12 self-center" disabled={locked}
      leftIcon={<Icon icon={RotateCcw} size="inline" />} onPress={flip}>{t(flipped ? 'vocabularyFlashcards.showFront' : 'vocabularyFlashcards.flip')}</Button>
  </View>;
}
