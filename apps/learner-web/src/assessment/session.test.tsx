import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/client';
import type { ApiOptions } from '@/api/client';
import type { AssessmentSessionView } from '@/grammar/types';
import { i18n } from '@/i18n';
import { Resume, deadline } from './session';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request }, me: { id: 'owner' } }) }));
afterEach(() => { cleanup(); request.mockReset(); });

const session: AssessmentSessionView = {
  id: 'sample', domain: 'toeic', mode: 'DRILL', title: 'Practice', revision: 8, status: 'OPEN',
  answers: { first: 'A' }, questions: ['first', 'next'].map((id, i) => ({
    id, number: i + 1, itemId: id, text: id, options: [{ key: 'A', text: id }],
  })), result: null, createdAt: '2026-04-01T10:00:00Z', expiresAt: '2026-04-02T10:00:00Z',
};

async function open() {
  await i18n.changeLanguage('en');
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Resume domain="toeic" id="sample" /></MemoryRouter></QueryClientProvider>);
  await screen.findByRole('heading', { name: 'TOEIC session' });
}

it('autosaves the full restored DRILL snapshot and stops after a stale revision', async () => {
  request.mockResolvedValueOnce(session).mockRejectedValueOnce(new HttpError(409, 'STALE_REVISION'));
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'A. next' }));
  await screen.findByText(/This session changed or closed/, {}, { timeout: 2000 });
  expect(JSON.parse(request.mock.calls[1][1].body)).toEqual({ answers: { first: 'A', next: 'A' }, revision: 8 });
  expect(screen.getByRole('button', { name: 'A. next' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Submit test' })).toBeDisabled();
  expect(screen.queryByText('Check answer')).toBeNull();
});

it('restores checked feedback, locks confirmed STUDY answers and submits at the updated revision', async () => {
  const study = { ...session, mode: 'STUDY', checkedFeedback: [{ id: 'first', correct: true, explanationVi: 'Previous' }] };
  request.mockResolvedValueOnce(study).mockResolvedValueOnce({ revision: 9, feedback: { id: 'next', correct: false, explanationVi: 'Next' } })
    .mockResolvedValueOnce({ ...study, status: 'SUBMITTED' });
  await open();
  expect(screen.getByRole('button', { name: 'A. first' })).toBeDisabled();
  expect(screen.getByText(/Previous/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'A. next' }));
  fireEvent.click(screen.getByText('Check answer'));
  await screen.findByText(/Incorrect/);
  fireEvent.click(screen.getByText('Submit test'));
  await screen.findByText('SUBMITTED');
  expect(JSON.parse(request.mock.calls[2][1].body)).toEqual({ answers: { first: 'A', next: 'A' }, revision: 9 });
});

it('locks a full test with missing times instead of starting a new clock', async () => {
  request.mockResolvedValueOnce({ ...session, mode: 'FULL_TEST' });
  await open();
  expect(screen.getByText(/Cannot verify test time/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'A. next' })).toBeDisabled();
  expect(request).toHaveBeenCalledTimes(1);
});

it('honours pinned durations, clamps to expiry and submits once after the test deadline', async () => {
  const full = { ...session, mode: 'FULL_TEST' as const, listeningDurationSeconds: 60, readingDurationSeconds: 120 };
  expect(deadline(full)).toBe(Date.parse('2026-04-01T10:03:00Z'));
  expect(deadline({ ...full, expiresAt: '2026-04-01T10:01:00Z' })).toBe(Date.parse('2026-04-01T10:01:00Z'));
  request.mockImplementationOnce(async (_path: string, options: ApiOptions) => {
    options.onServerDate?.('Wed, 01 Apr 2026 10:04:00 GMT');
    return full;
  }).mockResolvedValueOnce({ ...full, status: 'SUBMITTED' });
  await open();
  await waitFor(() => expect(screen.getByText('SUBMITTED')).toBeVisible());
  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[1][0]).toMatch(/submit$/);
});
