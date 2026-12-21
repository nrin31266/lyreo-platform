import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from './theme';

const key = 'lyreo.learner.theme';
const root = document.documentElement;
const mount = () => renderHook(useTheme, { wrapper: ThemeProvider });

function systemPreference(matches: boolean) {
  const media = Object.assign(new EventTarget(), { matches });
  vi.stubGlobal('matchMedia', () => media);
  return (dark: boolean) => {
    media.matches = dark;
    act(() => { media.dispatchEvent(new Event('change')); });
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  delete root.dataset.theme;
  root.classList.remove('dark');
});

it('tracks system changes unless an explicit choice is active, including after reload', () => {
  const system = systemPreference(true);
  localStorage.setItem(key, 'unknown');
  const view = mount();
  expect(view.result.current.mode).toBe('system');
  expect(root.dataset.theme).toBe('dark');
  system(false);
  expect(root.dataset.theme).toBe('light');
  act(() => view.result.current.setMode('light'));
  system(true);
  expect(root.classList.contains('dark')).toBe(false);
  view.unmount();
  const { result } = mount();
  expect(result.current.mode).toBe('light');
  act(() => result.current.setMode('system'));
  expect(root.classList.contains('dark')).toBe(true);
});

it('allows reversible previews and persists only the committed choice', () => {
  localStorage.setItem(key, 'light');
  const { result } = mount();
  act(() => result.current.preview('dark'));
  expect(result.current.isPreviewing).toBe(true);
  expect(root.dataset.theme).toBe('dark');
  expect(localStorage.getItem(key)).toBe('light');
  act(() => result.current.cancelPreview());
  expect(root.dataset.theme).toBe('light');
  act(() => result.current.preview('dark'));
  act(() => result.current.commitPreview());
  expect(result.current.isPreviewing).toBe(false);
  expect(localStorage.getItem(key)).toBe('dark');
});

it('restores the latest cross-tab preference on cancel and follows storage clear', () => {
  systemPreference(false);
  const { result } = mount();
  act(() => result.current.preview('light'));
  localStorage.setItem(key, 'dark');
  act(() => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'dark' })); });
  expect(result.current.resolvedTheme).toBe('light');
  act(() => result.current.cancelPreview());
  expect(result.current.resolvedTheme).toBe('dark');
  localStorage.clear();
  act(() => { window.dispatchEvent(new StorageEvent('storage')); });
  expect(result.current.mode).toBe('system');
  expect(result.current.resolvedTheme).toBe('light');
});

it('keeps the current tab usable when browser storage is denied', () => {
  const deny = () => { throw new DOMException('Storage disabled', 'SecurityError'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(deny);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(deny);
  systemPreference(true);
  const { result } = mount();
  expect(result.current.resolvedTheme).toBe('dark');
  act(() => result.current.setMode('light'));
  expect(root.dataset.theme).toBe('light');
});
