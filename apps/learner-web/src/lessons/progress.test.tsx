import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/errors';
import { i18n } from '@/i18n';
import { Component } from './progress';

const id = 'e44a60d4-518b-46ca-a807-8653b7c7fedd';
const clip = { videoId: 'a1b2c3d4e5f', startMs: 1000, endMs: 61000 };
const pending = { ...clip, id, title: 'A short clip', state: 'RUNNING', origin: 'CREATED', saved: true };
const ready = { ...pending, state: 'READY' };

function Destination() {
  return <p>{JSON.stringify(useLocation().state)}</p>;
}

function mount(request = vi.fn().mockResolvedValue(pending), events = vi.fn(), lessonId = id) {
  const api = { request, events, binary: vi.fn().mockResolvedValue(undefined), signal: new AbortController().signal };
  const client = new QueryClient();
  const invalidate = vi.spyOn(client, 'invalidateQueries');
  const view = render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/lessons/personal/' + lessonId]}>
      <Routes>
        <Route element={<Outlet context={{ api, me: { id: 'me' } }} />}>
          <Route path="/lessons/personal/:lessonId" element={<Component />} />
          <Route path="/lessons" element={<Link to="/elsewhere">Shelf</Link>} />
          <Route path="/elsewhere" element={<p>Another page</p>} />
          <Route path="/lessons/create" element={<Destination />} />
        </Route>
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>);
  return { ...view, api, invalidate };
}

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(cleanup);

it('rechecks after a dropped stream, resumes and stops on the first terminal snapshot', async () => {
  const request = vi.fn().mockResolvedValueOnce(pending).mockResolvedValue({ ...pending, step: 'TRANSCRIBING' });
  const events = vi.fn().mockImplementationOnce(async function* () {
    yield { event: 'lesson-progress', data: JSON.stringify(pending) };
    throw new Error('connection lost');
  }).mockImplementation(async function* () {
    yield { event: 'lesson-progress', data: JSON.stringify(ready) };
    yield { event: 'lesson-progress', data: JSON.stringify(pending) };
  });
  const { invalidate } = mount(request, events);
  expect((await screen.findByText('Get the transcript')).getAttribute('aria-current')).toBe('step');
  expect(await screen.findByText('Reconnecting to live updates…')).toBeTruthy();
  const link = await screen.findByRole('link', { name: 'Choose activity' }, { timeout: 3500 });
  expect(link.getAttribute('href')).toBe('/lessons/' + id);
  expect(events).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledTimes(2);
  for (const key of ['lessons', 'entitlements']) {
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['learner', 'me', key] });
  }
});

it('aborts the subscription on route exit without reopening it', async () => {
  const events = vi.fn(async function* (_, { signal }) {
    await new Promise(resolve => signal.addEventListener('abort', resolve));
    yield { event: 'lesson-progress', data: JSON.stringify(ready) };
  });
  const { api, unmount } = mount(undefined, events);
  await waitFor(() => expect(events).toHaveBeenCalledOnce());
  unmount();
  expect(events.mock.calls[0][1].signal.aborted).toBe(true);
  expect(api.request).toHaveBeenCalledOnce();
});

it('never requests an invalid route id', () => {
  const { api } = mount(undefined, undefined, 'invalid');
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(api.request).not.toHaveBeenCalled();
});

it('clears the previous snapshot and stops reconnecting when access is revoked', async () => {
  const events = vi.fn(() => { throw new HttpError(403); });
  const { api } = mount(undefined, events);
  expect((await screen.findByRole('alert')).textContent).toContain(i18n.t('request.denied'));
  expect(screen.queryByText(pending.title)).toBeNull();
  expect(api.request).toHaveBeenCalledOnce();
  expect(events).toHaveBeenCalledOnce();
});

it('does not offer deletion for a saved public lesson', async () => {
  const { api } = mount(vi.fn().mockResolvedValue({ ...ready, origin: 'SAVED' }));
  await screen.findByText('Lesson ready');
  expect(screen.queryByRole('button')).toBeNull();
  expect(api.events).not.toHaveBeenCalled();
});

it('offers the original range for another attempt after a failure', async () => {
  const user = userEvent.setup();
  mount(vi.fn().mockResolvedValue({ ...pending, state: 'FAILED', error: 'NOT_ENGLISH' }));
  expect((await screen.findByRole('alert')).textContent).toContain('English');
  await user.click(screen.getByRole('link', { name: 'Retry' }));
  expect(await screen.findByText(JSON.stringify({ retry: clip }))).toBeTruthy();
});

it.each([
  [pending, 'Cancel creation', '/cancel', 'POST'],
  [ready, 'Delete lesson', '', 'DELETE'],
] as const)('requires confirmation before writing %j', async (snapshot, label, suffix, method) => {
  const user = userEvent.setup();
  const { api } = mount(vi.fn().mockResolvedValue(snapshot), vi.fn(() => []));
  await user.click(await screen.findByRole('button', { name: label }));
  expect(api.binary).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  expect(await screen.findByText('Shelf')).toBeTruthy();
  expect(api.binary).toHaveBeenCalledWith('/api/v1/lessons/mine/' + id + suffix, { method });
});

it('refreshes the shelf without redirecting if the learner leaves during cancellation', async () => {
  const user = userEvent.setup();
  const { api, invalidate } = mount(undefined, vi.fn(() => []));
  let complete!: () => void;
  api.binary.mockReturnValue(new Promise<void>(resolve => { complete = resolve; }));
  await user.click(await screen.findByRole('button', { name: 'Cancel creation' }));
  await user.click(screen.getByRole('button', { name: 'Confirm' }));
  await user.click(screen.getByRole('link', { name: 'Back to my lessons' }));
  await user.click(screen.getByRole('link', { name: 'Shelf' }));
  complete();
  await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['learner', 'me', 'lessons'] }));
  expect(screen.getByText('Another page')).toBeTruthy();
});
