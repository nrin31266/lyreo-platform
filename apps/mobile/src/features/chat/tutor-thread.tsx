import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApiClient } from '@/api/api-provider';
import { generateIdempotencyKey } from '@/api/client';
import { ApiError } from '@/api/errors';
import { queryKeys } from '@/api/query-keys';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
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

export function TutorThread({ initialId, studyContext }: {
  initialId?: string;
  studyContext?: AskAiContext;
}) {
  const { t, i18n } = useTranslation('mobile');
  const client = useApiClient();
  const queryClient = useQueryClient();
  const gate = useOptionalLearnerGate();
  const { getFeature, isFetching } = useEntitlements();
  const learnerLevel = gate?.status === 'ready' ? gate.profile.profile?.currentLevel : undefined;
  const [conversationId, setConversationId] = useState(initialId);
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<{ question: string; reply: TutorReply }[]>([]);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const inFlight = useRef(false);
  const attempt = useRef<{ idempotencyKey: string; request: TutorQuestion } | null>(null);
  const detail = useQuery({
    queryKey: queryKeys.chat.conversation(conversationId ?? 'new'),
    queryFn: ({ signal }) => getTutorConversation(client, conversationId!, signal),
    enabled: Boolean(conversationId),
  });
  const feature = getFeature(chatFeature);
  const latestReply = turns.at(-1)?.reply;
  const quota = isFetching ? latestReply?.remainingQuota ?? feature?.remaining : feature?.remaining ?? latestReply?.remainingQuota;
  const resetAt = formatResetAtUtc(feature?.resetAt ?? latestReply?.quotaResetAt, i18n.resolvedLanguage);

  const send = useMutation({
    mutationFn: (turn: NonNullable<typeof attempt.current>) => askTutor(client, turn.request, turn.idempotencyKey),
    onSuccess: (reply, turn) => {
      setConversationId(reply.conversationId);
      setTurns((current) => [...current, { question: turn.request.question, reply }]);
      setDraft('');
      attempt.current = null;
      void queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversations() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.chat.conversation(reply.conversationId) });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.kind === 'forbidden') setUpgradeOpen(true);
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: queryKeys.entitlements.all() }); },
  });

  async function sendQuestion() {
    const question = draft.trim();
    if (!question || question.length > TUTOR_QUESTION_LIMIT || inFlight.current) return;
    inFlight.current = true;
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

  const storedMessages = detail.data?.messages ?? [];
  const storedIds = new Set(storedMessages.map((message) => message.id));
  const messages: TutorMessage[] = [
    ...storedMessages,
    ...turns.filter(({ reply }) => !storedIds.has(reply.messageId)).flatMap(({ question, reply }): TutorMessage[] => [
      { id: `local:${reply.messageId}`, role: 'USER', content: question },
      { id: reply.messageId, role: 'ASSISTANT', content: reply.answer },
    ]),
  ];
  const sendError = send.error instanceof ApiError ? send.error : null;
  const unavailable = Boolean(initialId && detail.isError && !detail.data);
  const waiting = Boolean(initialId && detail.isPending);
  const hasContext = Boolean(studyContext && (studyContext.title || studyContext.excerpt));
  const chips = suggestions[studyContext?.sourceType ?? 'general'];

  return <View className="gap-3">
    {hasContext && !messages.length ? <View className="gap-1 rounded-md bg-primary-subtle p-3">
      {studyContext?.title ? <Text variant="subtitle" className="text-primary-subtle-foreground">{studyContext.title}</Text> : null}
      {studyContext?.excerpt ? <Text variant="caption" numberOfLines={4} className="text-primary-subtle-foreground">{studyContext.excerpt}</Text> : null}
    </View> : null}
    {detail.isError ? <ErrorState onRetry={() => void detail.refetch()} /> : null}
    {waiting ? <Skeleton className="h-24 w-full" /> : null}
    {messages.map((message) => <View key={message.id} className={cn('max-w-full gap-1 rounded-lg p-3',
      message.role === 'USER' ? 'self-end bg-primary-subtle' : 'self-stretch bg-muted')}>
      <Text variant="micro" className="font-semibold">{t(message.role === 'USER' ? 'chat.you' : 'chat.tutor')}</Text>
      <Text selectable>{message.content}</Text>
    </View>)}
    {!messages.length && !waiting && !unavailable ? <View className="flex-row flex-wrap gap-2">
      {chips.map((chip) => <Chip key={chip} label={t(`chat.suggestions.${chip}`)}
        disabled={send.isPending} onPress={() => setDraft(t(`chat.suggestions.${chip}`))} />)}
    </View> : null}
    {send.isPending ? <Text variant="caption" accessibilityLiveRegion="polite">{t('chat.replying')}</Text> : null}
    {send.isError && sendError?.kind !== 'forbidden' ? <Text variant="caption" accessibilityLiveRegion="polite" className="text-destructive">
      {t(sendError?.kind === 'timeout' ? 'chat.timeout' : sendError?.kind === 'rateLimited' ? 'chat.rateLimited' : 'chat.sendFailed')}
    </Text> : null}
    {quota != null ? <Text variant="caption" numeric>{t('chat.remaining', { quota })}{resetAt ? ` · ${t('chat.resets', { date: resetAt })}` : ''}</Text> : null}
    <Input label={t('chat.question')} placeholder={t('chat.questionPlaceholder')} value={draft} onChangeText={setDraft}
      multiline maxLength={TUTOR_QUESTION_LIMIT} editable={!send.isPending && !unavailable && !waiting}
      className="max-h-36" />
    <Button loading={send.isPending} disabled={!draft.trim() || unavailable || waiting}
      onPress={() => void sendQuestion()}>{t('chat.send')}</Button>
    <UpgradePromptSheet open={upgradeOpen} onClose={() => setUpgradeOpen(false)} featureLabel={t('chat.tutor')}
      featureAccess={feature} error={sendError?.kind === 'forbidden' ? sendError : undefined} />
  </View>;
}
