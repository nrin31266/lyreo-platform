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

export function askTutor(client: ApiClient, question: TutorQuestion, idempotencyKey: string) {
  const context = question.context;
  return client.request<TutorReply>(`${CHAT}/ask`, {
    method: 'POST',
    timeoutTier: 'chat',
    idempotencyKey,
    body: JSON.stringify({
      conversationId: question.conversationId,
      question: question.question.trim(),
      learnerLevel: (context?.learnerLevel ?? question.learnerLevel)?.slice(0, 20),
      title: question.conversationId ? undefined : context?.title?.trim().slice(0, 120),
      context: context && {
        sourceType: context.sourceType,
        title: context.title?.trim().slice(0, 120),
        excerpt: context.excerpt?.trim().slice(0, 1200),
      },
    }),
  });
}
