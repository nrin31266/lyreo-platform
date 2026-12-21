import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { api } from '@/lib/api';
import { DonationPage } from './DonationPage';

vi.mock('@/lib/api', () => ({ api: vi.fn() }));
afterEach(cleanup);

it('previews the destination before saving a revision-checked publication', async () => {
  const user = userEvent.setup();
  await i18n.changeLanguage('en');
  const initial = { enabled: false, revision: 0, purpose: 'Test only', url: '' };
  const draft = { ...initial, enabled: true, url: 'https://example.invalid/test' };
  vi.mocked(api).mockResolvedValueOnce(initial).mockResolvedValueOnce({ ...draft, revision: 1 });
  render(<I18nextProvider i18n={i18n}><QueryClientProvider client={new QueryClient()}>
    <DonationPage />
  </QueryClientProvider></I18nextProvider>);
  const address = await screen.findByLabelText('Public HTTPS address');
  await user.type(address, 'http://example.invalid');
  const save = screen.getByRole('button', { name: 'Save settings' });
  expect(save).toBeDisabled();
  await user.clear(address);
  await user.type(address, draft.url);
  expect(screen.getByRole('img')).toBeVisible();
  expect(api).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole('checkbox'));
  await user.click(save);
  await waitFor(() => expect(api).toHaveBeenCalledWith('/api/v1/admin/donation', {
    method: 'PUT', body: JSON.stringify(draft),
  }));
  expect(await screen.findByText('Settings saved')).toBeVisible();
});
