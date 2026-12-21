import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/client';
import { i18n } from '@/i18n';
import { Component } from './index';
import { displayDefaults, type StudyPreferences } from './use-study-preferences';

const initial: StudyPreferences = { preferredAccent: 'US', defaultPlaybackSpeed: 1, ...displayDefaults };
const path = '/api/v1/learner/preferences';
const accent = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Pronunciation accent' });
const speed = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Playback speed' });
const button = (name: string) => screen.getByRole('button', { name });

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(cleanup);

function setup() {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const controller = new AbortController();
  const request = vi.fn(async (_path: string, options: RequestInit): Promise<StudyPreferences> =>
    options.method === 'PUT' ? JSON.parse(String(options.body)) : initial);
  const account = { api: { request, signal: controller.signal }, me: { id: 'a' } };
  const show = () => render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Routes>
          <Route element={<Outlet context={account} />}><Route index element={<Component />} /></Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { show, user, request, client, controller };
}

it('serializes rapid edits and commits the newest complete document', async () => {
  const { show, user, request } = setup();
  show();
  await screen.findByText('Saved');
  let release!: (result: StudyPreferences) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  await user.selectOptions(accent(), 'UK');
  await screen.findByText('Saving…');
  await user.selectOptions(speed(), '1.25');
  expect(request).toHaveBeenCalledTimes(2);
  release({ ...initial, preferredAccent: 'UK' });
  await screen.findByText('Saved');
  expect(request).toHaveBeenLastCalledWith(path, expect.objectContaining({ method: 'PUT' }));
  expect(JSON.parse(String(request.mock.calls[2][1].body))).toEqual({
    ...initial, preferredAccent: 'UK', defaultPlaybackSpeed: 1.25,
  });
  expect(accent().value).toBe('UK');
  expect(speed().value).toBe('1.25');
});

it('keeps session overrides across route changes, never sending them with account edits', async () => {
  const { show, user, request } = setup();
  const page = show();
  await screen.findByText('Saved');
  await user.click(screen.getByText('This session'));
  await user.selectOptions(speed(), '1.5');
  await user.click(screen.getByRole('switch', { name: 'Thought groups' }));
  expect(request).toHaveBeenCalledTimes(1);
  page.unmount();
  show();
  await screen.findByText('Saved');
  expect(speed().value).toBe('1');
  await user.selectOptions(accent(), 'UK');
  await waitFor(() => expect(request).toHaveBeenCalledTimes(3));
  expect(JSON.parse(String(request.mock.calls[2][1].body))).toEqual({ ...initial, preferredAccent: 'UK' });
  await user.click(screen.getByText('This session'));
  expect(speed().value).toBe('1.5');
  expect(accent().value).toBe('UK');
  await user.click(button('Clear session changes'));
  await waitFor(() => expect(speed().value).toBe('1'));
  expect(request).toHaveBeenCalledTimes(3);
});

it('keeps the draft after a lost response and retries the identical snapshot', async () => {
  const { show, user, request } = setup();
  show();
  await screen.findByText('Saved');
  request.mockRejectedValueOnce(new HttpError(0, 'OFFLINE', 'case-1'));
  await user.selectOptions(accent(), 'UK');
  await screen.findByText('Not synced');
  expect(accent().value).toBe('UK');
  expect(screen.getByRole('alert').textContent).toContain('case-1');
  await user.click(button('Try again'));
  await screen.findByText('Saved');
  expect(request.mock.calls[2][1].body).toBe(request.mock.calls[1][1].body);
});

it.each([403, 409])('requires an explicit reload instead of repeating a rejected PUT (%s)', async status => {
  const { show, user, request } = setup();
  show();
  await screen.findByText('Saved');
  request.mockRejectedValueOnce(new HttpError(status));
  await user.selectOptions(speed(), '1.25');
  await screen.findByText('Not synced');
  expect(screen.queryByText('Try again')).toBeNull();
  expect(speed().matches(':disabled')).toBe(true);
  await user.click(button('Reload account defaults'));
  await screen.findByText('Saved');
  expect(speed().value).toBe('1');
  expect(request.mock.calls.filter(([, options]) => options.method === 'PUT')).toHaveLength(1);
});

it('ignores a stale reload after a newer edit and cannot repopulate cache after sign-out', async () => {
  const { show, user, request, controller, client } = setup();
  const view = show();
  await screen.findByText('Saved');
  request.mockRejectedValueOnce(new HttpError(0, 'NETWORK'));
  await user.selectOptions(accent(), 'UK');
  await screen.findByText('Not synced');
  let load!: (result: StudyPreferences) => void;
  let save!: (result: StudyPreferences) => void;
  request.mockImplementationOnce(() => new Promise(resolve => { load = resolve; }));
  await user.click(button('Reload account defaults'));
  request.mockImplementationOnce(() => new Promise(resolve => { save = resolve; }));
  await user.selectOptions(speed(), '1.5');
  await screen.findByText('Saving…');
  await act(async () => load(initial));
  expect(screen.getByRole('status').textContent).toBe('Saving…');
  expect(speed().value).toBe('1.5');
  view.unmount();
  controller.abort();
  client.clear();
  await act(async () => save(initial));
  expect(client.getQueryCache().getAll()).toHaveLength(0);
});

it('honors rate limiting and preserves the last unsynced selection until retry', async () => {
  const { show, user, request } = setup();
  show();
  await screen.findByText('Saved');
  request.mockRejectedValueOnce(new HttpError(429, 'RATE_LIMITED', 'case-2', 60));
  await user.selectOptions(speed(), '1.75');
  await screen.findByText('Not synced');
  expect(screen.getByRole<HTMLButtonElement>('button', { name: /Try again/ }).disabled).toBe(true);
  expect(speed().value).toBe('1.75');
  expect(request).toHaveBeenCalledTimes(2);
});

it('never writes fallback values after a malformed GET and can reload', async () => {
  const { show, user, request } = setup();
  request.mockResolvedValueOnce({ ...initial, defaultPlaybackSpeed: 5 });
  show();
  await screen.findByRole('alert');
  expect(screen.queryByRole('combobox')).toBeNull();
  await user.click(button('Try again'));
  await screen.findByText('Saved');
  expect(request.mock.calls.every(([, options]) => !options.method)).toBe(true);
});
