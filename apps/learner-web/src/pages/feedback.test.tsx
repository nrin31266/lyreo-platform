import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { Component as Feedback } from './feedback';
import { Component as Inbox, destination } from './inbox';

const request = vi.fn();
const id = '81000000-0000-4000-8000-000000000007';
const ticket = { id, category: 'BUG', message: 'Test report', reply: '<b>Resolved</b>', revision: 1, createdAt: '2026-01-01' };
vi.mock('@/auth/gate', () => ({
  useLearner: () => ({ me: { id: 'owner' }, api: { request, signal: new AbortController().signal } }),
}));
afterEach(() => { cleanup(); request.mockReset(); });

function open(path: string) {
  render(<I18nextProvider i18n={i18n}><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/feedback/:ticketId?" element={<Feedback />} />
      <Route path="/notifications" element={<Inbox />} />
    </Routes></MemoryRouter>
  </QueryClientProvider></I18nextProvider>);
  return userEvent.setup();
}

it('preserves an idempotency key when retrying the same feedback after a lost response', async () => {
  request.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(ticket).mockResolvedValue([ticket]);
  const user = open('/feedback');
  await user.type(screen.getByRole('textbox'), ticket.message);
  const send = screen.getByRole('button', { name: 'Send feedback' });
  await user.click(send);
  expect(await screen.findByRole('alert')).toBeVisible();
  await user.click(send);
  expect(await screen.findByText(ticket.message)).toBeVisible();
  expect(request.mock.calls[1][1].idempotencyKey).toBeTruthy();
  expect(request.mock.calls[1][1]).toEqual(request.mock.calls[2][1]);
});

it('marks an unread notification before opening its private ticket and renders replies as text', async () => {
  const item = { id, category: 'SYSTEM', actionRoute: '/feedback/' + id, title: 'Reply ready', read: false };
  request.mockResolvedValueOnce({ items: [item], unreadCount: 1, hasMore: false })
    .mockImplementation(async (path: string) => path.includes('feedback') ? ticket : { items: [], unreadCount: 0 });
  const user = open('/notifications');
  await user.click(await screen.findByRole('button', { name: 'Mark as read and open' }));
  await waitFor(() => expect(request).toHaveBeenNthCalledWith(2, '/api/v1/notifications/' + id + '/read', { method: 'POST' }));
  expect(await screen.findByText(ticket.reply)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Edit feedback' })).toBeNull();
});

it('allows only known notification actions with canonical UUIDs', () => {
  const route = (actionRoute: string) => destination({ actionRoute, category: 'SYSTEM' });
  for (const value of ['/feedback/' + id, '/lessons/personal/' + id, '/lessons/' + id + '?mode=WATCH']) {
    expect(route(value)).toBe(value);
  }
  for (const value of ['https://example.invalid', '//example.invalid', '/feedback/../account', '/feedback/' + id + '?to=//x']) {
    expect(route(value)).toBeNull();
  }
});
