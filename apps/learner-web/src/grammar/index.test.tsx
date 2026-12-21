import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './index';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request }, me: { id: 'owner' } }) }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path.startsWith('/api/v1/assessment-sessions?')) return { items: [] }; if (path.startsWith('/api/v1/grammar/catalogs/topic/page')) return { items: [{ id: 'topic', kind: 'topic', title: 'Basics', titleEn: 'Basics', description: null, questionCount: 1, locked: false, lockReason: null }], total: 1, page: 0, size: 50, hasMore: false };
    if (path === '/api/v1/assessment-sessions/session' || path.endsWith('/catalogs/topic/topic/sessions')) return { id: 'session', domain: 'grammar', revision: 1, status: 'OPEN', mode: 'STUDY', title: 'Basics', questions: [{ id: 'q1', itemId: 'item', number: 1, text: 'Choose one', options: [{ key: 'A', text: 'First' }, { key: 'B', text: 'Second' }] }], answers: {}, result: null };
    if (path.endsWith('/questions/q1/check')) return { revision: 2, feedback: { id: 'q1', correct: true, correctAnswer: 'A', explanationVi: 'Good', translationVi: null } };
    throw new Error(`unexpected ${path} ${init?.method ?? 'GET'}`);
  });
});

it('starts a pinned grammar session, checks with revision and shows Core feedback', async () => {
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={['/grammar']}><Component /></MemoryRouter></QueryClientProvider>);
  await user.click(await screen.findByRole('button', { name: 'Start session' }));
  await user.click(await screen.findByRole('button', { name: 'A. First' }));
  await user.click(screen.getByRole('button', { name: 'Check answer' }));
  await waitFor(() => expect(request.mock.calls.some(([path]) => String(path).endsWith('/questions/q1/check'))).toBe(true));
  const [, init] = request.mock.calls.find(([path]) => String(path).endsWith('/questions/q1/check')) as [string, { body: string }];
  expect(JSON.parse(init.body)).toEqual({ revision: 1, answer: 'A' });
  expect(screen.getByText('OPEN')).toBeVisible();
  expect(screen.getByText(/Correct/)).toBeVisible();
});
