import { ThemeProvider } from './theme';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { routes } from './app';
import { i18n } from './i18n';

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await i18n.changeLanguage('en');
});

it('keeps the current page and translates the recovery action when storage is denied', async () => {
  const user = userEvent.setup();
  const router = createMemoryRouter(routes, { initialEntries: ['/unknown/route'] });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('Storage disabled', 'SecurityError');
  });

  render(<ThemeProvider><RouterProvider router={router} /></ThemeProvider>);
  await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'vi');

  expect(document.documentElement.lang).toBe('vi');
  expect(screen.getByRole('heading').textContent).toBe('Không tìm thấy trang');
  expect(screen.getByRole('link', { name: 'Về trang chủ' }).getAttribute('href')).toBe('/');
  expect(router.state.location.pathname).toBe('/unknown/route');
});
