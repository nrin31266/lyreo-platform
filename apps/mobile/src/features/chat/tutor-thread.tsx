import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp, ArrowUpLeft, History, Paperclip, RefreshCw, SquarePen, X } from 'lucide-react-native';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, View, type TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useKeyboardState } from 'react-native-keyboard-controller';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Mascot } from '@/components/ui/mascot';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { MarkdownText } from '@/components/ui/markdown-text';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { formatResetAtUtc, useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import {
  askTutor, getTutorConversation, TUTOR_QUESTION_LIMIT, visibleTutorContext,
  type AskAiContext, type TutorMessage, type TutorQuestion, type TutorReply,
} from './tutor-api';

const chatFeature = 'chat.tutor';
const suggestions = {
  lesson_sentence: ['explain', 'pronunciation', 'examples'],
  lexicon_entry: ['examples', 'nuance', 'pronunciation'],
  grammar_question: ['why', 'rule', 'examples'],
  toeic_question: ['why', 'strategy', 'examples'],
  vocabulary_entry: ['examples', 'nuance', 'pronunciation'],
  general: ['words', 'correct', 'quiz'],
} as const;

const Message = memo(function Message({ role, content }: Pick<TutorMessage, 'role' | 'content'>) {
  const { t } = useTranslation('mobile');
  const learner = role === 'USER';
  return <View className={cn('gap-1', learner
    ? 'max-w-[88%] self-end rounded-xl rounded-br-sm bg-primary-subtle px-3 py-2'
    : 'self-stretch py-1')}>
    <View className="flex-row items-center gap-1.5">
      {!learner ? <Mascot mood="speaking" size="xs" /> : null}
      <Text variant="caption" className={cn('font-semibold', learner ? 'text-primary-subtle-foreground' : 'text-primary')}>
        {t(learner ? 'chat.you' : 'chat.tutor')}
      </Text>
    </View>
    {learner ? (
      <Text selectable className="leading-6 text-primary-subtle-foreground">{content}</Text>
    ) : (
      <MarkdownText value={content} />
    )}
  </View>;
});

const renderMessage = ({ item }: { item: TutorMessage }) => <Message role={item.role} content={item.content} />;
const messageKey = (message: TutorMessage) => message.id;
const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

export function TutorThread({
  initialId,
  studyContext,
  onConversationStart,
  onOpenHistory,
  onNewConversation,
  onMissingInitial,
}: {
  initialId?: string;
  studyContext?: AskAiContext;
  onConversationStart?: (id: string) => void;
  onOpenHistory?: () => void;
  onNewConversation?: () => void;
  onMissingInitial?: () => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const keyboard = useKeyboardState(state => state.isVisible);
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const { getFeature, isFetching, isError: quotaUnavailable } = useEntitlements();
  const learnerLevel = gate?.status === 'ready' ? gate.profile.profile?.currentLevel : undefined;
  const [conversationId, setConversationId] = useState(initialId);
  const manuallyReset = useRef(false);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState(() => visibleTutorContext(studyContext));
  const [expanded, setExpanded] = useState(false);
  const [retryAt, setRetryAt] = useState(() => client.getRateLimitCooldownUntil?.('chat') ?? 0);
  const [cooldown, setCooldown] = useState(() => secondsLeft(retryAt));
  useEffect(() => {
    const remaining = secondsLeft(retryAt);
    setCooldown(remaining);
    if (!remaining) return;
    const timer = setInterval(() => {
      const seconds = secondsLeft(retryAt);
      setCooldown(seconds);
      if (!seconds) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);
  const [turns, setTurns] = useState<{ question: string; reply: TutorReply }[]>([]);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<{ idempotencyKey: string; request: TutorQuestion } | null>(null);
  const list = useRef<FlatList<TutorMessage>>(null);
  const input = useRef<TextInput>(null);
  const followingReply = useRef(true);
  const detail = useQuery({
    queryKey: queryKeys.chat.conversation(conversationId ?? 'new'),
    queryFn: ({ signal }) => getTutorConversation(client, conversationId!, signal),
    enabled: Boolean(conversationId),
  });
  useEffect(() => {
    if (!conversationId && initialId && !manuallyReset.current) {
      setConversationId(initialId);
    }
  }, [conversationId, initialId]);
  useEffect(() => {
    if (
      initialId
      && conversationId === initialId
      && detail.error instanceof ApiError
      && detail.error.kind === 'notFound'
    ) {
      setConversationId(undefined);
      setTurns([]);
      attempt.current = null;
      onMissingInitial?.();
    }
  }, [conversationId, detail.error, initialId, onMissingInitial]);
  const feature = getFeature(chatFeature);
  const latestReply = turns.at(-1)?.reply;
  const preferReply = (isFetching || quotaUnavailable) && latestReply != null;
  const quota = preferReply ? latestReply.remainingQuota : feature?.remaining ?? latestReply?.remainingQuota;
  const resetDate = preferReply ? latestReply.quotaResetAt : feature?.resetAt ?? latestReply?.quotaResetAt;
  const resetAt = useMemo(
    () => quota === 0 ? formatResetAtUtc(resetDate, i18n.resolvedLanguage) : undefined,
    [quota, resetDate, i18n.resolvedLanguage],
  );

  const send = useMutation({
    mutationKey: queryKeys.chat.conversation(conversationId ?? 'new'),
    mutationFn: (turn: NonNullable<typeof attempt.current>) => askTutor(client, turn.request, turn.idempotencyKey),
    onSuccess: (reply, turn) => {
      if (!conversationId) onConversationStart?.(reply.conversationId);
      setConversationId(reply.conversationId);
      setTurns((current) => [...current, { question: turn.request.question, reply }]);
      setDraft('');
      attempt.current = null;
      void queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversation(reply.conversationId) });
    },
    onError: (error) => {
      if (!(error instanceof ApiError)) return;
      if (error.kind === 'forbidden') setUpgradeOpen(true);
      if (error.kind === 'rateLimited') {
        setRetryAt(client.getRateLimitCooldownUntil?.('chat') ?? Date.now() + (error.retryAfterSeconds ?? 60) * 1000);
      }
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() }); },
  });

  async function sendQuestion() {
    const question = draft.trim();
    if (!question || question.length > TUTOR_QUESTION_LIMIT || inFlight.current || sendDisabled) return;
    const blockedUntil = client.getRateLimitCooldownUntil?.('chat');
    if (blockedUntil && blockedUntil > Date.now()) {
      setRetryAt(blockedUntil);
      return;
    }
    inFlight.current = true;
    followingReply.current = true;
    if (attempt.current?.request.question !== question || attempt.current.request.conversationId !== conversationId) {
      attempt.current = { idempotencyKey: generateIdempotencyKey(), request: {
        question, conversationId, learnerLevel, context: attached,
      } };
    }
    try {
      await send.mutateAsync(attempt.current);
    } catch {
      // Keep the draft and key for a retry of the same question.
    } finally {
      inFlight.current = false;
    }
  }

  // Reconcile server replies only when the feed changes, never per keystroke.
  const messages = useMemo(() => {
    const saved = detail.data?.messages ?? [];
    const storedIds = new Set(saved.map((message) => message.id));
    const unsynced = turns.filter(({ reply }) => !storedIds.has(reply.messageId));
    if (!unsynced.length) return saved;
    return [...saved, ...unsynced.flatMap(({ question, reply }): TutorMessage[] => [
      { id: `local:${reply.messageId}`, role: 'USER', content: question },
      { id: reply.messageId, role: 'ASSISTANT', content: reply.answer },
    ])];
  }, [detail.data?.messages, turns]);
  const sendError = send.error instanceof ApiError ? send.error : null;
  const unavailable = Boolean(conversationId && detail.isError && !detail.data);
  const waiting = Boolean(conversationId && detail.isPending);
  const prompts = suggestions[attached?.sourceType ?? 'general'];
  const source = attached ? t(`chat.sources.${attached.sourceType}`) : null;
  const longExcerpt = attached?.excerpt && (attached.excerpt.length > 96 || attached.excerpt.includes('\n'));
  const editable = !send.isPending && !unavailable && !waiting;
  const edit = (value: string) => {
    if (send.isError) send.reset();
    setDraft(value);
  };
  const startNewConversation = () => {
    if (send.isPending) return;
    manuallyReset.current = true;
    setConversationId(undefined);
    setTurns([]);
    setDraft('');
    attempt.current = null;
    if (send.isError) send.reset();
    onNewConversation?.();
  };
  const pendingQuestion = send.isPending ? send.variables?.request.question : undefined;
  const sendDisabled = !draft.trim() || !editable || cooldown > 0;
  const canRetry = send.isError && sendError?.kind !== 'forbidden' && sendError?.kind !== 'rateLimited';

  return <View className="min-h-0 flex-1">
    <FlatList
      ref={list}
      data={messages}
      keyExtractor={messageKey}
      renderItem={renderMessage}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerClassName="gap-3 pb-3"
      onScroll={({ nativeEvent: { contentSize, layoutMeasurement, contentOffset } }) => {
        followingReply.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 64;
      }}
      onContentSizeChange={() => {
        if (followingReply.current && (messages.length || pendingQuestion)) list.current?.scrollToEnd({ animated: false });
      }}
      ListHeaderComponent={attached || detail.isError ? <View className="gap-3">
        {attached ? <View className="gap-1 border-l-2 border-primary pl-3">
          <Text variant="eyebrow">{source}</Text>
          {attached.title ? <Text className="font-semibold">{attached.title}</Text> : null}
          {attached.excerpt ? <Text selectable numberOfLines={expanded || !longExcerpt ? undefined : 3}
            className="text-sm leading-5">{attached.excerpt}</Text> : null}
          {longExcerpt ? <Button variant="ghost" size="sm" className="min-h-12 self-start px-0"
            accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)}>
            {t(expanded ? 'chat.collapse' : 'chat.expand')}
          </Button> : null}
        </View> : null}
        {detail.isError ? <ErrorState onRetry={() => void detail.refetch()} /> : null}
      </View> : null}
      ListEmptyComponent={waiting ? <Skeleton className="h-24 w-full" />
        : !unavailable && !pendingQuestion ? <View className="gap-3">
          {!attached ? <View className="flex-row items-center gap-3 py-2">
            <Mascot mood="writing" size="md" />
            <Text variant="h3" className="min-w-0 flex-1">{t('chat.welcome')}</Text>
          </View> : null}
          <View className="gap-1">
            <Text variant="caption" className="font-semibold">{t('chat.tryAsking')}</Text>
            {prompts.map(prompt => {
              const suggestion = t(`chat.suggestions.${prompt}`);
              return <Pressable key={prompt} accessibilityRole="button" accessibilityLabel={suggestion}
                className="min-h-12 flex-row items-center gap-3 border-b border-border/60 py-2 active:bg-muted"
                onPress={() => {
                  edit(suggestion);
                  input.current?.focus();
                }}>
                <Text className="min-w-0 flex-1 text-sm font-medium leading-5">{suggestion}</Text>
                <Icon icon={ArrowUpLeft} size="inline" tone="primary" accessible={false} />
              </Pressable>;
            })}
          </View>
        </View> : null}
      ListFooterComponent={pendingQuestion ? <View className="gap-3">
        <Message role="USER" content={pendingQuestion} />
        <Text accessibilityLiveRegion="polite" variant="caption">{t('chat.replying')}</Text>
      </View> : null}
    />
    <View className="gap-1 border-t border-border pb-1 pt-2">
      {cooldown > 0 ? <Text variant="caption" numeric>{t('chat.retryIn', { seconds: cooldown })}</Text>
        : canRetry ? <View className="flex-row items-center gap-2">
          <Text variant="caption" accessibilityLiveRegion="polite" className="min-w-0 flex-1 text-destructive">
            {t(sendError?.kind === 'timeout' ? 'chat.timeout' : 'chat.sendFailed')}
          </Text>
          <Button variant="ghost" size="sm" className="min-h-12" disabled={sendDisabled}
            leftIcon={<Icon icon={RefreshCw} size="inline" tone="primary" />} onPress={() => void sendQuestion()}>
            {t('chat.resend')}
          </Button>
        </View> : null}
      {attached ? <View className="flex-row items-center gap-2">
        <Icon icon={Paperclip} size="inline" tone="muted" accessible={false} />
        <Text variant="caption" className="min-w-0 flex-1" numberOfLines={2}>{t('chat.attached')} · {source}</Text>
        <IconButton icon={<Icon icon={X} size="inline" tone="muted" />} disabled={!editable}
          accessibilityLabel={t('chat.detach')} onPress={() => {
            setAttached(undefined);
            // Removing an attachment changes the request fingerprint, even with identical text.
            attempt.current = null;
            if (send.isError) send.reset();
          }} />
      </View> : null}
      <Input ref={input} accessibilityLabel={t('chat.question')} placeholder={t('chat.questionPlaceholder')}
        value={send.isPending ? '' : draft} onChangeText={edit} multiline maxLength={TUTOR_QUESTION_LIMIT} editable={editable}
        className="max-h-24" rightAction={<IconButton variant="default" size="sm" accessibilityLabel={t('chat.send')}
          accessibilityState={{ disabled: sendDisabled, busy: send.isPending }} disabled={sendDisabled}
          icon={<Icon icon={ArrowUp} tone="primaryForeground" accessible={false} />}
          onPress={() => void sendQuestion()} />} />
      {quota != null || onOpenHistory || (conversationId && onNewConversation) || draft.length >= TUTOR_QUESTION_LIMIT - 200
        ? <View className="flex-row flex-wrap items-center gap-x-2">
          {quota != null ? <Text variant="caption" numeric className="min-w-0 shrink">
            {t('chat.remaining', { quota })}{quota === 0 && resetAt ? ` · ${t('chat.resets', { date: resetAt })}` : ''}
          </Text> : null}
          {draft.length >= TUTOR_QUESTION_LIMIT - 200 ? <Text variant="caption" numeric>
            {t('chat.limit', { count: draft.length, limit: TUTOR_QUESTION_LIMIT })}
          </Text> : null}
          {!keyboard && (onOpenHistory || (conversationId && onNewConversation)) ? (
            <View className="ml-auto flex-row items-center gap-1">
              {conversationId && onNewConversation ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 px-1.5"
                  leftIcon={<Icon icon={SquarePen} size="inline" tone="primary" accessible={false} />}
                  disabled={send.isPending}
                  onPress={startNewConversation}
                >
                  {t('chat.newConversation')}
                </Button>
              ) : null}
              {onOpenHistory ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-11 px-1.5"
                  leftIcon={<Icon icon={History} size="inline" tone="primary" accessible={false} />}
                  disabled={send.isPending}
                  onPress={onOpenHistory}
                >
                  {t('chat.openHistory')}
                </Button>
              ) : null}
            </View>
          ) : null}
        </View> : null}
    </View>
    <UpgradePromptSheet open={upgradeOpen} onClose={() => setUpgradeOpen(false)} featureLabel={t('chat.tutor')}
      featureAccess={feature} error={sendError?.kind === 'forbidden' ? sendError : undefined} />
  </View>;
}
