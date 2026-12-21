import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import { ThemeProvider } from '@/theme';
import { i18n } from '@/i18n';
import { Component } from './help-hub';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('filters practical help and keeps donation state truthful', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ enabled: false })));
  render(<QueryClientProvider client={new QueryClient()}><I18nextProvider i18n={i18n}><ThemeProvider><MemoryRouter initialEntries={['/help']}><Component /></MemoryRouter></ThemeProvider></I18nextProvider></QueryClientProvider>);
  expect(await screen.findByRole('heading', { name: 'How can we help?' })).toBeVisible();
  await user.type(screen.getByRole('searchbox', { name: 'Search help' }), 'microphone');
  expect(screen.getByRole('heading', { name: 'Audio and microphone' })).toBeVisible();
  expect(screen.queryByRole('heading', { name: 'Plans and quotas' })).toBeNull();
  await user.click(screen.getByRole('link', { name: 'Donate' }));
  expect(await screen.findByRole('heading', { name: 'Donations are not configured' })).toBeVisible();
});
import '@testing-library/jest-dom/vitest';

it('renders the local QR, enlarges it and keeps the address available if copying fails', async () => {
  const user = userEvent.setup();
  const url = 'https://example.invalid/test';
  const request = vi.fn().mockResolvedValue(Response.json({ enabled: true, purpose: 'Test only', url }));
  vi.stubGlobal('fetch', request);
  const copy = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('blocked'));
  render(<QueryClientProvider client={new QueryClient()}><I18nextProvider i18n={i18n}>
    <ThemeProvider><MemoryRouter initialEntries={['/donate']}><Component /></MemoryRouter></ThemeProvider>
  </I18nextProvider></QueryClientProvider>);
  expect(await screen.findByText(url)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Enlarge QR code' }));
  expect(screen.getByRole('img', { name: 'QR code for the address below' })).toHaveAttribute('width', '480');
  await user.click(screen.getByRole('button', { name: 'Copy address' }));
  expect(await screen.findByText(/copy it manually/)).toBeVisible();
  expect(copy).toHaveBeenCalledWith(url);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith('/api/v1/public/donation', expect.objectContaining({ credentials: 'omit' }));
  copy.mockRestore();
});
