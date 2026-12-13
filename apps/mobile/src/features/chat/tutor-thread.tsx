import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUp } from 'lucide-react-native';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, View, type TextInput } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Text } from '@/components/ui/text';
import { useOptionalLearnerGate } from '@/features/account/learner-gate';
import { UpgradePromptSheet } from '@/features/entitlement/upgrade-prompt-sheet';
import { formatResetAtUtc, useEntitlements } from '@/features/entitlement/use-entitlements';
import { cn } from '@/lib/utils';
import {
  askTutor, getTutorConversation, TUTOR_QUESTION_LIMIT,
  type AskAiContext, type TutorMessage, type TutorQuestion, type TutorReply,
} from './tutor-api';

const chatFeature = 'chat.tutor';
const suggestions = {
  lesson_sentence: ['explain', 'pronunciation', 'examples'],
  lexicon_entry: ['examples', 'nuance', 'pronunciation'],
  grammar_question: ['why', 'rule', 'examples'],
  toeic_question: ['why', 'strategy', 'examples'],
  vocabulary_entry: ['examples', 'nuance', 'pronunciation'],
  general: ['examples', 'rule', 'strategy'],
} as const;

const Message = memo(function Message({ role, content }: Pick<TutorMessage, 'role' | 'content'>) {
  const { t } = useTranslation('mobile');
  const learner = role === 'USER';
  return <View className={cn('gap-1', learner ? 'max-w-[88%] self-end rounded-md bg-primary-subtle px-3 py-2' : 'self-stretch py-1')}>
    <Text variant="caption" className={cn('font-semibold', learner ? 'text-primary-subtle-foreground' : 'text-primary')}>
      {t(learner ? 'chat.you' : 'chat.tutor')}
    </Text>
    <Text selectable className={learner ? 'text-primary-subtle-foreground' : undefined}>{content}</Text>
  </View>;
});

const renderMessage = ({ item }: { item: TutorMessage }) => <Message role={item.role} content={item.content} />;
const messageKey = (message: TutorMessage) => message.id;
const secondsLeft = (deadline: number) => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));

export function TutorThread({ initialId, studyContext, onConversationStart, onOpenHistory }: {
  initialId?: string;
  studyContext?: AskAiContext;
  onConversationStart?: (id: string) => void;
  onOpenHistory?: () => void;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const { getFeature, isFetching, isError: quotaUnavailable } = useEntitlements();
  const learnerLevel = gate?.status === 'ready' ? gate.profile.profile?.currentLevel : undefined;
  const [conversationId, setConversationId] = useState(initialId);
  const [draft, setDraft] = useState('');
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
        question, conversationId, learnerLevel, context: studyContext,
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
  const unavailable = Boolean(initialId && detail.isError && !detail.data);
  const waiting = Boolean(initialId && detail.isPending);
  const hasContext = Boolean(studyContext && (studyContext.title || studyContext.excerpt));
  const chips = suggestions[studyContext?.sourceType ?? 'general'];
  const pendingQuestion = send.isPending ? send.variables?.request.question : undefined;
  const sendDisabled = !draft.trim() || send.isPending || unavailable || waiting || cooldown > 0;

  return <View className="min-h-0 flex-1">
    <FlatList
      ref={list}
      data={messages}
      keyExtractor={messageKey}
      renderItem={renderMessage}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      contentContainerClassName="gap-3 pb-3"
      onScroll={({ nativeEvent: { contentSize, layoutMeasurement, contentOffset } }) => {
        followingReply.current = contentSize.height - layoutMeasurement.height - contentOffset.y < 64;
      }}
      onContentSizeChange={() => {
        if (followingReply.current && (messages.length || pendingQuestion)) list.current?.scrollToEnd({ animated: false });
      }}
      ListHeaderComponent={hasContext || detail.isError ? <View className="gap-3">
        {hasContext ? <View className="gap-1 border-l-2 border-primary pl-3">
          {studyContext?.title ? <Text variant="caption" className="font-semibold">{studyContext.title}</Text> : null}
          {studyContext?.excerpt ? <Text numberOfLines={4}>{studyContext.excerpt}</Text> : null}
        </View> : null}
        {detail.isError ? <ErrorState onRetry={() => void detail.refetch()} /> : null}
      </View> : null}
      ListEmptyComponent={waiting ? <Skeleton className="h-24 w-full" />
        : !unavailable && !pendingQuestion ? <View className="gap-2">
          <Text variant="caption" className="font-semibold">{t('chat.tryAsking')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {chips.map((chip) => <Chip key={chip} label={t(`chat.suggestions.${chip}`)} className="min-h-12 max-w-full"
              onPress={() => {
                setDraft(t(`chat.suggestions.${chip}`));
                input.current?.focus();
              }} />)}
          </View>
        </View> : null}
      ListFooterComponent={pendingQuestion ? <View className="gap-3">
        <Message role="USER" content={pendingQuestion} />
        <Text accessibilityLiveRegion="polite" variant="caption">{t('chat.replying')}</Text>
      </View> : null}
    />
    <View className="gap-2 border-t border-border pb-2 pt-2">
      {cooldown > 0 ? <Text variant="caption" numeric>{t('chat.retryIn', { seconds: cooldown })}</Text>
        : send.isError && sendError?.kind !== 'forbidden' && sendError?.kind !== 'rateLimited'
          ? <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">
            {t(sendError?.kind === 'timeout' ? 'chat.timeout' : 'chat.sendFailed')}
          </Text> : null}
      <Input ref={input} accessibilityLabel={t('chat.question')} placeholder={t('chat.questionPlaceholder')} value={draft} onChangeText={setDraft}
        multiline maxLength={TUTOR_QUESTION_LIMIT} editable={!send.isPending && !unavailable && !waiting}
        className="max-h-24"
        rightAction={<IconButton variant="default" size="sm" accessibilityLabel={t('chat.send')}
          accessibilityState={{ disabled: sendDisabled, busy: send.isPending }} disabled={sendDisabled}
          icon={<Icon icon={ArrowUp} tone="primaryForeground" accessible={false} />}
          onPress={() => void sendQuestion()} />}
      />
      {quota != null || onOpenHistory ? <View className="flex-row flex-wrap items-center justify-between gap-x-2">
        {quota != null ? <Text variant="caption" numeric className="min-w-0 shrink">
          {t('chat.remaining', { quota })}{quota === 0 && resetAt ? ` · ${t('chat.resets', { date: resetAt })}` : ''}
        </Text> : null}
        {onOpenHistory ? <Button variant="ghost" size="sm" className="ml-auto" onPress={onOpenHistory}>{t('chat.openHistory')}</Button> : null}
      </View> : null}
    </View>
    <UpgradePromptSheet open={upgradeOpen} onClose={() => setUpgradeOpen(false)} featureLabel={t('chat.tutor')}
      featureAccess={feature} error={sendError?.kind === 'forbidden' ? sendError : undefined} />
  </View>;
}
