import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import type { LessonActivity, LessonDetail } from '../types';
import { Dictation } from './index';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request, signal: new AbortController().signal }, me: { id: 'learner' } }) }));
vi.mock('@/media/audio', () => ({ AudioPlayer: () => <div data-testid="audio" /> }));

const lesson: LessonDetail = {
  id: '81000000-0000-4000-8000-000000000007', title: 'The last train', description: null, imageUrl: null,
  sourceType: 'AUDIO', revision: 1, videoId: null, sourceStartMs: null, sourceEndMs: null, audioReady: true,
  cefr: 'A2', contentType: null, accent: null, locale: 'en', channelId: null, channelTitle: null,
  categories: [], progress: { status: 'IN_PROGRESS', startedAt: null, completedAt: null, lastActivityAt: null, completedActivities: 0, totalPracticeActivities: 1 },
  activities: [{ id: '84000000-0000-4000-8000-000000000072', activityType: 'DICTATION', position: 2, enabled: true, status: 'IN_PROGRESS', completedItems: 0, totalItems: 1, bestScore: null, startedAt: null, completedAt: null, lastPracticedAt: null }],
  sentences: [], updatedAt: '2026-01-01T00:00:00Z', accessMode: 'PUBLIC', requiredFeatureKey: null, locked: false,
};
const activity: LessonActivity = {
  lessonId: lesson.id, revision: 1, videoId: null, sourceStartMs: null, sourceEndMs: null, audioReady: true,
  activity: lesson.activities[0], hintLevel: 'NONE', properNounHints: false,
  sentences: [{ id: '83000000-0000-4000-8000-000000000071', position: 1, audioStartMs: 0, audioEndMs: 1600,
    text: '____ me by the ____.', expectedText: null, attempted: false, words: [], properNounHints: [], translation: null,
    ipa: null, ipaAccent: null, ipaVersion: null, vocabulary: [], grammar: [], notes: [], thoughtGroups: [], wordPool: ['Meet', 'me', 'by', 'the', 'bank'] }],
};

beforeEach(async () => { await i18n.changeLanguage('en'); request.mockReset().mockImplementation(async (path: string, _init?: RequestInit) => {
  if (!path.includes('check-progress')) return activity;
  return { matched: true, serverScore: 100, expectedText: 'Meet me by the bank.', translation: 'Gặp tôi cạnh ngân hàng nhé.', activityCompleted: true, completedItems: 1, totalItems: 1 };
}); });

it('does not expose an unattempted answer and sends the server contract with a stable key', async () => {
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Dictation lesson={lesson} activityId={activity.activity.id} /></MemoryRouter></QueryClientProvider>);
  const answer = await screen.findByLabelText('Your answer');
  expect(answer).not.toHaveValue('Meet me by the bank.');
  await user.type(answer, 'Meet me by the bank.');
  await user.click(screen.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(request.mock.calls.filter(([path]) => String(path).includes('check-progress'))).toHaveLength(1));
  const [, init] = request.mock.calls.find(([path]) => String(path).includes('check-progress')) as [string, { body: string; idempotencyKey: string }];
  expect(JSON.parse(init.body)).toEqual({ sentenceId: activity.sentences[0].id, answer: 'Meet me by the bank.', revealFull: false });
  expect(init.idempotencyKey).toMatch(/[0-9a-f-]{36}/);
  expect(await screen.findByTestId('dictation-answer-reveal')).toHaveTextContent('Meet me by the bank.');
});

it('restores the confirmed answer after reloading an attempted sentence', async () => {
  const attempted = { ...activity, sentences: [{ ...activity.sentences[0], attempted: true, expectedText: 'Meet me by the bank.' }] };
  request.mockImplementation(async () => attempted);
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Dictation lesson={lesson} activityId={activity.activity.id} /></MemoryRouter></QueryClientProvider>);
  expect(await screen.findByLabelText('Your answer')).toHaveValue('Meet me by the bank.');
  expect(screen.getByLabelText('Your answer')).toHaveAttribute('readonly');
});
