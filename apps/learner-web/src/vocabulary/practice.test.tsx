import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component } from './practice';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request } }) }));

beforeEach(async () => {
  await i18n.changeLanguage('en');
  request.mockReset().mockImplementation(async (path: string, init?: RequestInit & { idempotencyKey?: string }) => {
    if (path === '/api/v1/vocabulary/units/unit/sessions') return {
      id: 'session', revision: 3, status: 'OPEN', questions: [{ id: 'question', prompt: 'A masked word', mode: 'GUESS_WORD' }],
    };
    if (path === '/api/v1/vocabulary/sessions/session/questions/question/check') return { correct: true };
    throw new Error(`unexpected ${path} ${init?.method ?? 'GET'}`);
  });
});

function renderAt(entry = '/vocabulary/practice?unit=unit') {
  return render(<QueryClientProvider client={new QueryClient()}><MemoryRouter initialEntries={[entry]}><Component /></MemoryRouter></QueryClientProvider>);
}

it('starts a versioned Guess Word session and checks by Enter with idempotency', async () => {
  const user = userEvent.setup();
  renderAt();
  expect(await screen.findByRole('heading', { name: 'Vocabulary practice' })).toBeVisible();
  await user.type(screen.getByRole('textbox', { name: 'Answer' }), 'hello');
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Answer' }), { key: 'Enter' });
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
  expect(await screen.findByRole('alert')).toHaveTextContent('Choose a vocabulary unit first.');
  expect(request).not.toHaveBeenCalled();
});
