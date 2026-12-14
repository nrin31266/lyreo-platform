import type { ApiClient } from '@/api/client';

export type AskAiSourceType =
  | 'lesson_sentence' | 'lexicon_entry' | 'grammar_question' | 'toeic_question' | 'vocabulary_entry' | 'general';

export type AskAiContext = {
  sourceType: AskAiSourceType;
  sourceId?: string;
  title?: string;
  excerpt?: string;
  promptHint?: string;
  learnerLevel?: string;
  metadata?: Record<string, string | number | boolean | undefined>;
};

export type TutorConversation = {
  id: string;
  title: string;
  updatedAt: string;
  lastMessagePreview: string | null;
  messageCount: number;
};

export type TutorMessage = {
  id: string;
  role: 'USER' | 'ASSISTANT';
  content: string;
};

export type TutorDetail = {
  conversation: TutorConversation;
  messages: TutorMessage[];
};

type ConversationPage = { items: TutorConversation[]; page: number; hasMore: boolean };

export type TutorReply = {
  conversationId: string;
  messageId: string;
  answer: string;
  remainingQuota: number;
  quotaResetAt: string | null;
};

export type TutorQuestion = {
  conversationId?: string;
  question: string;
  learnerLevel?: string;
  context?: AskAiContext;
};

export const TUTOR_QUESTION_LIMIT = 2000;
export const tutorLastConversationKey = (owner: string) => `lyreo:tutor:last-conversation:${owner}`;
const CHAT = '/api/v1/chat';
const conversations = `${CHAT}/conversations`;
const detail = (id: string) => `${conversations}/${encodeURIComponent(id)}`;

export function listTutorConversations(client: ApiClient, page: number, signal?: AbortSignal) {
  return client.request<ConversationPage>(`${conversations}?page=${page}&size=20`, { signal });
}

export function getTutorConversation(client: ApiClient, id: string, signal?: AbortSignal) {
  return client.request<TutorDetail>(detail(id), { signal });
}

export function renameTutorConversation(client: ApiClient, id: string, title: string) {
  return client.request<TutorConversation>(detail(id), { method: 'PATCH', body: JSON.stringify({ title: title.trim() }) });
}

export function deleteTutorConversation(client: ApiClient, id: string) {
  return client.request<void>(detail(id), { method: 'DELETE' });
}

// Preview and transmit the same allowlisted fields. Never forward IDs, full route data,
// learner selections, hidden answers, or arbitrary source metadata into a model prompt.
function clip(value: string | undefined, max: number) {
  const text = value?.trim().slice(0, max);
  if (!text) return undefined;
  const last = text.charCodeAt(text.length - 1);
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text;
}

export function visibleTutorContext(context?: AskAiContext): AskAiContext | undefined {
  if (!context) return;
  const title = clip(context.title, 120);
  const excerpt = clip(context.excerpt, 1200);
  return title || excerpt ? { sourceType: context.sourceType, title, excerpt } : undefined;
}

export function askTutor(client: ApiClient, question: TutorQuestion, idempotencyKey: string) {
  const context = visibleTutorContext(question.context);
  return client.request<TutorReply>(`${CHAT}/ask`, {
    method: 'POST',
    timeoutTier: 'chat',
    idempotencyKey,
    body: JSON.stringify({
      conversationId: question.conversationId,
      question: question.question.trim(),
      learnerLevel: clip(question.context?.learnerLevel ?? question.learnerLevel, 20),
      title: question.conversationId ? undefined : context?.title,
      context,
    }),
  });
}
