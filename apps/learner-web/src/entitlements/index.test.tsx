import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/client';
import { retryRead } from '@/api/errors';
import { i18n } from '@/i18n';
import { Component, type FeatureAccess } from './index';

const plan = { learnerId: 'a', tier: 'FREE', validUntil: null, entitlements: [] };
const cards: FeatureAccess = {
  featureKey: 'vocabulary.saved-cards', limitType: 'CAPACITY', limit: 100,
  granted: true, used: 14, remaining: 86, resetAt: null, lockReason: null,
};

function mount(request: ReturnType<typeof vi.fn>) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: retryRead } } });
  function page(id: string) {
    return <QueryClientProvider client={cache}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={{ api: { request }, me: { id } }} />}>
            <Route index element={<Component />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>;
  }
  const view = render(page('a'));
  return { cache, switchAccount: () => view.rerender(page('b')) };
}

afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('en');
});

it('renders usage, the actual quota reset time and lock reasons, omitting unsupported capabilities', async () => {
  const resetAt = '2026-12-21T17:00:00Z';
  const request = vi.fn().mockResolvedValue({ ...plan, entitlements: [
    cards,
    { ...cards, featureKey: 'lesson.youtube.create', limitType: 'PERIOD_USAGE',
      used: 8, limit: 8, remaining: 0, granted: false, lockReason: 'QUOTA_EXCEEDED', resetAt },
    { featureKey: 'grammar.advanced', limitType: 'GRANT', granted: false, lockReason: 'FEATURE_GRANT_REQUIRED' },
    { featureKey: 'toeic.full-access', limitType: 'GRANT', granted: false, lockReason: 'FEATURE_UNAVAILABLE' },
    { ...cards, featureKey: 'chat.tutor' },
  ] });
  mount(request);
  await screen.findByText('Free plan');
  expect(request).toHaveBeenCalledWith('/api/v1/entitlements', { signal: expect.any(AbortSignal) });
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(4);
  expect(screen.getByRole('progressbar', { name: 'Saved vocabulary' }).getAttribute('value')).toBe('14');
  screen.getByText('86 left');
  screen.getByText('0 left');
  screen.getByText('Limit reached');
  screen.getByText('Requires Plus');
  screen.getByText('Currently unavailable');
  expect(screen.getByText(/^Resets/).getAttribute('datetime')).toBe(resetAt);
});

it('refreshes the server plan, handles a lower capacity and renders zero limits without inventing a reset', async () => {
  await i18n.changeLanguage('vi');
  const user = userEvent.setup();
  const request = vi.fn().mockResolvedValueOnce({
    ...plan, tier: 'PLUS', validUntil: '2026-12-24T00:00:00Z',
    entitlements: [{ ...cards, granted: false, limit: 10, remaining: 0, lockReason: 'QUOTA_EXCEEDED' }],
  }).mockResolvedValue({
    ...plan, entitlements: [{ ...cards, limit: 0, used: null, remaining: null, granted: false, lockReason: null }],
  });
  mount(request);
  await screen.findByText('Gói Plus');
  screen.getByText('Đã đầy');
  screen.getByText('Đã dùng 14 trên 10');
  screen.getByText(/^Có hiệu lực đến/);
  await user.click(screen.getByRole('button', { name: 'Làm mới' }));
  await screen.findByText('Gói miễn phí');
  screen.getByText('Hạn mức 0');
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.queryByText(/^Cấp lại/)).toBeNull();
});

it('cancels the old learner request and rejects responses for a different learner', async () => {
  const request = vi.fn().mockReturnValueOnce(new Promise(() => {}))
    .mockResolvedValue({ ...plan, entitlements: [cards] });
  const { cache, switchAccount } = mount(request);
  switchAccount();
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  await screen.findByRole('alert');
  expect(screen.queryByText('Saved vocabulary')).toBeNull();
  expect(cache.getQueryData(['learner', 'b', 'entitlements'])).toBeUndefined();
});

it('removes cached plan details during an account change and shows a new empty snapshot', async () => {
  const request = vi.fn().mockResolvedValueOnce({ ...plan, tier: 'PLUS', entitlements: [cards] })
    .mockResolvedValue({ ...plan, learnerId: 'b' });
  const { switchAccount, cache } = mount(request);
  await screen.findByText('Plus plan');
  switchAccount();
  expect(screen.queryByText('Saved vocabulary')).toBeNull();
  await screen.findByText('No features to show yet.');
  expect(cache.getQueryData(['learner', 'b', 'entitlements'])).toEqual({ ...plan, learnerId: 'b' });
});

it('shows the request reference and recovers with a manual retry', async () => {
  const user = userEvent.setup();
  const request = vi.fn().mockRejectedValueOnce(new HttpError(403, 'ACCESS_DENIED', 'ref-04'))
    .mockResolvedValue({ ...plan, entitlements: [cards] });
  mount(request);
  await screen.findByText('Reference ref-04');
  await user.click(screen.getByRole('button', { name: 'Try again' }));
  await screen.findByText('Saved vocabulary');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(request).toHaveBeenCalledTimes(2);
});
