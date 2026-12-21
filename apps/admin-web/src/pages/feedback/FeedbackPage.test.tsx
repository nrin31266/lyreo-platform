import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { api } from '@/lib/api';
import { FeedbackPage } from './FeedbackPage';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));
afterEach(cleanup);

it('requires a reply and sends the observed ticket revision before refreshing the queue', async () => {
  await i18n.changeLanguage('en');
  const user = userEvent.setup();
  const ticket = { id: 'ticket', message: '<img src="x">', revision: 3, category: 'RATING', stars: 4, difficulty: 'RIGHT' };
  vi.mocked(api).mockResolvedValueOnce([ticket]).mockResolvedValueOnce(ticket).mockResolvedValue([]);
  render(<I18nextProvider i18n={i18n}><QueryClientProvider client={new QueryClient()}>
    <FeedbackPage />
  </QueryClientProvider></I18nextProvider>);
  expect(await screen.findByText(ticket.message)).toBeVisible();
  const close = screen.getByRole('button', { name: 'Reply and close' });
  expect(close).toBeDisabled();
  await user.type(screen.getByRole('textbox', { name: 'Reply' }), 'Thank you');
  await user.click(close);
  expect(await screen.findByText('No open feedback.')).toBeVisible();
  expect(api).toHaveBeenCalledWith('/api/v1/admin/feedback/ticket/close', {
    method: 'POST', body: JSON.stringify({ revision: 3, reply: 'Thank you' }),
  });
});
