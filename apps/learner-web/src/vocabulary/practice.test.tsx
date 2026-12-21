import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './practice';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request } }) }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  let currentSession: any;
  const session = {
    id: '11111111-1111-4111-8111-111111111111', unitTitle: 'Unit', mode: 'GUESS_WORD',
    createdAt: '2026-12-22T00:00:00Z', revision: 3, interactionVersion: 2, status: 'OPEN',
    questions: [{ id: '22222222-2222-4222-8222-222222222222', prompt: 'A masked word', maskedTerm: 'h••lo', mode: 'GUESS_WORD', hintsRemaining: 1, checked: false }],
    checkedFeedback: [], answers: {}, result: null,
  };
  currentSession = session;
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path === '/api/v1/vocabulary/units/33333333-3333-4333-8333-333333333333/sessions') return session;
    if (path.startsWith('/api/v1/vocabulary/sessions?')) return { items: [], page: 0, size: 20, total: 0, hasMore: false };
    if (path === '/api/v1/vocabulary/sessions/11111111-1111-4111-8111-111111111111') return currentSession;
    if (path === '/api/v1/vocabulary/sessions/11111111-1111-4111-8111-111111111111/questions/22222222-2222-4222-8222-222222222222/check') {
      currentSession = { ...session, revision: 4, questions: [{ ...session.questions[0], checked: true }], checkedFeedback: [{ questionId: session.questions[0].id, correct: true, gaveUp: false, correctAnswer: 'hello', learnerAnswer: 'hello' }], answers: { [session.questions[0].id]: 'hello' } };
      return currentSession;
    }
    throw new Error(`unexpected ${path} ${init?.method ?? 'GET'}`);
  });
});

function renderAt(entry = '/vocabulary/practice?unit=33333333-3333-4333-8333-333333333333') {
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[entry]}><Component /></MemoryRouter></QueryClientProvider>);
}

it('starts a versioned Guess Word session and checks by Enter with idempotency', async () => {
  const user = userEvent.setup();
  renderAt();
  expect(await screen.findByRole('heading', { name: 'Vocabulary practice' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Start practice' }));
  const answer = await screen.findByRole('textbox', { name: 'Answer' });
  await user.type(answer, 'hello');
  await user.click(screen.getByRole('button', { name: 'Check' }));
  await waitFor(() => expect(request.mock.calls.some(([path]) => String(path).endsWith('/check'))).toBe(true));
  const startCall = request.mock.calls.find(([path]) => String(path).endsWith('/sessions')) as [string, { body: string; idempotencyKey: string }];
  expect(JSON.parse(startCall[1].body)).toMatchObject({ mode: 'GUESS_WORD', limit: 10, interactionVersion: 2 });
  expect(startCall[1].idempotencyKey).toMatch(/[0-9a-f-]{36}/);
  const checkCall = request.mock.calls.find(([path]) => String(path).endsWith('/check')) as [string, { body: string; idempotencyKey: string }];
  expect(JSON.parse(checkCall[1].body)).toEqual({ revision: 3, answer: 'hello', giveUp: false });
  expect(checkCall[1].idempotencyKey).toMatch(/[0-9a-f-]{36}/);
  expect(await screen.findByRole('status')).toHaveTextContent('Correct');
});

it('requires a unit in the launch URL', async () => {
  renderAt('/vocabulary/practice');
  expect(await screen.findByRole('link', { name: 'Choose a vocabulary unit first.' })).toBeVisible();
  expect(request.mock.calls.some(([path]) => String(path).includes('/units/'))).toBe(false);
});
