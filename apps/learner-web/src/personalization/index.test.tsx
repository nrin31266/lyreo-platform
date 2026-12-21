import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { Component } from './index';
import { CosmeticThemeSync, oceanAvailable } from './cosmetics';
import type { ApiClient } from '@/api/client';
import { i18n } from '@/i18n';

const request = vi.hoisted(() => vi.fn());
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api: { request }, me: { id: 'learner-a' } }) }));
const emptyCosmetics = { theme: 'DEFAULT', oceanOwned: false, oceanRentalExpiresAt: null, oceanTrialExpiresAt: null, trialQuantity: 1, trialHistory: [], frame: 'NONE', banner: 'NONE', sticker: 'NONE', title: 'NONE', sound: 'OFF', favorites: [] } as const;
const initialRoom = { revision: 0, plantPosition: 'LEFT', lampPosition: 'RIGHT', companionVisible: true, focusMinutes: 25, breakMinutes: 5, phase: 'FOCUS', remainingSeconds: 1500, endsAt: null };
afterEach(() => { cleanup(); request.mockReset(); });

it('renders room layout and can undo an unsaved choice before starting a persisted timer', async () => {
  await i18n.changeLanguage('en');
  request.mockImplementation((path: string, options?: RequestInit) => {
    if (path.endsWith('/cosmetics')) return Promise.resolve(emptyCosmetics);
    if (options?.method === 'PUT') return Promise.resolve({ ...initialRoom, revision: 1, endsAt: new Date(Date.now() + 1500000).toISOString() });
    return Promise.resolve(initialRoom);
  });
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Component /></MemoryRouter></QueryClientProvider>);
  const plant = await screen.findByLabelText('Plant') as HTMLSelectElement;
  expect(plant.value).toBe('LEFT');
  await user.selectOptions(plant, 'RIGHT');
  expect(plant.value).toBe('RIGHT');
  await user.click(within(screen.getByRole('region', { name: 'Room layout' })).getByRole('button', { name: 'Undo changes' }));
  expect(plant.value).toBe('LEFT');
  await user.click(screen.getByRole('button', { name: 'Start' }));
  expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();
  expect(request).toHaveBeenCalledWith('/api/v1/learner/study-room', expect.objectContaining({ method: 'PUT', body: expect.stringContaining('"action":"START"') }));
  expect(screen.getByRole('timer').textContent).toMatch(/24:5\d|25:00/);
});

it('applies the owned Ocean theme globally and removes it when the account component unmounts', async () => {
  const api = { request: vi.fn().mockResolvedValue({ ...emptyCosmetics, theme: 'OCEAN', oceanOwned: true }) } as unknown as ApiClient;
  const { unmount } = render(<QueryClientProvider client={new QueryClient()}><CosmeticThemeSync api={api} learnerId="learner-a" /></QueryClientProvider>);
  await vi.waitFor(() => expect(document.documentElement.dataset.cosmetic).toBe('ocean'));
  unmount();
  expect(document.documentElement.dataset.cosmetic).toBeUndefined();
  expect(oceanAvailable({ ...emptyCosmetics, trialHistory: [], favorites: [], oceanTrialExpiresAt: '2025-01-01T00:00:00Z' }, Date.now())).toBe(false);
});

it('previews, saves and equips a seasonal combination without using the shop inventory', async () => {
  await i18n.changeLanguage('en');
  request.mockImplementation((path: string, options?: RequestInit) => {
    if (path.endsWith('/study-room')) return Promise.resolve(initialRoom);
    if (path.includes('/favorites/') && options?.method === 'PUT') {
      const saved = JSON.parse(String(options.body));
      return Promise.resolve({ ...emptyCosmetics, favorites: [{ id: path.split('/').at(-1), ...saved }] });
    }
    if (path.endsWith('/appearance')) return Promise.resolve({ ...emptyCosmetics, ...JSON.parse(String(options?.body)) });
    return Promise.resolve(emptyCosmetics);
  });
  const user = userEvent.setup();
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><Component /></MemoryRouter></QueryClientProvider>);
  const seasonal = await screen.findByRole('button', { name: /Tết/ });
  await user.click(seasonal);
  expect((screen.getByLabelText('Avatar frame') as HTMLSelectElement).value).toBe('TET');
  await user.type(screen.getByRole('textbox', { name: 'Combination name' }), 'Spring');
  await user.click(screen.getByRole('button', { name: 'Save favorite' }));
  expect(await screen.findByText('Spring')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Equip combination' }));
  await vi.waitFor(() => expect(request).toHaveBeenCalledWith('/api/v1/gamification/cosmetics/appearance', expect.objectContaining({ body: expect.stringContaining('"frame":"TET"') })));
});
