import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HttpError, type ApiOptions } from '@/api/client';
import { i18n } from '@/i18n';
import { SaveLesson, Shelf } from './index';

vi.mock('@/auth/gate', async () => ({
  useLearner: (await import('react-router-dom')).useOutletContext,
}));

beforeEach(async () => { await i18n.changeLanguage('en'); });
afterEach(cleanup);

const id = '81000000-0000-4000-8000-000000000003';
const privateId = '81000000-0000-4000-8000-000000000027';
const lesson = { id, title: 'At the station', channelTitle: 'Rail', saved: true, state: 'READY',
  origin: 'SAVED', progressSummary: { status: 'IN_PROGRESS' } };
const path = '/api/v1/lessons/mine';

function setup(items: typeof lesson[], cards = false, route = '/lessons?tab=mine') {
  const client = new QueryClient();
  const controller = new AbortController();
  const organization = { revision: 0, items: [] };
  const request = vi.fn(async (_path: string, init: ApiOptions) => {
    if (_path === path + '/organization') {
      if (init.method === 'PUT') {
        const change = JSON.parse(String(init.body));
        if (change.revision !== organization.revision) throw new HttpError(409, 'STALE_REVISION', 'stale');
        organization.items = change.items;
        organization.revision++;
      }
      return { ...organization };
    }
    if (init.method === 'POST') {
      items = [...items, lesson];
      return { id };
    }
    return { items };
  });
  const binary = vi.fn(async () => { items = []; });
  const api = { request, binary, signal: controller.signal };
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[route]}><Routes>
      <Route element={<Outlet context={{ api, me: { id: 'me' } }} />}>
        <Route path="/lessons" element={<>
          <Shelf />
          {cards && <><SaveLesson lessonId={id} /><SaveLesson lessonId={id} /></>}
        </>} />
      </Route>
    </Routes></MemoryRouter>
  </QueryClientProvider>);
  return { request, binary, client, controller, organization };
}

it('shares one read and one write between catalog and preview, then refreshes the shelf', async () => {
  const { request, binary } = setup([], true);
  const [first, second] = await screen.findAllByRole('button', { name: 'Save lesson' });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(path, expect.objectContaining({ signal: expect.any(AbortSignal) }));
  fireEvent.click(first);
  fireEvent.click(second);
  expect((await screen.findByRole('link')).getAttribute('href')).toBe('/lessons/' + id);
  expect(request).toHaveBeenCalledWith(path + '/' + id + '/save', { method: 'POST' });
  expect(request).toHaveBeenCalledTimes(4);
  const buttons = await screen.findAllByRole('button', { name: 'Remove from saved' });
  expect(buttons).toHaveLength(3);
  await userEvent.click(buttons[0]);
  await waitFor(() => expect(screen.queryByRole('link')).toBeNull());
  expect(binary).toHaveBeenCalledWith(path + '/' + id + '/save', { method: 'DELETE' });
  expect(binary).toHaveBeenCalledTimes(1);
});

it('keeps private creations and unavailable entries out of saved actions', async () => {
  setup([{ ...lesson, id: privateId, title: 'Private', origin: 'CREATED' },
    { ...lesson, saved: false }, { ...lesson, id: '../bad' }]);
  await screen.findByText(/Save a lesson from/);
  expect(screen.getByRole('link', { name: 'Private' }).getAttribute('href')).toBe('/lessons/' + privateId);
  expect(screen.getByRole('link', { name: 'Manage lesson' }).getAttribute('href')).toBe('/lessons/personal/' + privateId);
  expect(screen.queryByRole('button', { name: 'Remove from saved' })).toBeNull();
  expect(screen.queryByText(lesson.title)).toBeNull();
});

it('restores and combines search and progress without changing catalog filters', async () => {
  setup([lesson], false, '/lessons?tab=mine&q=coffee&savedQ=rail&savedProgress=IN_PROGRESS');
  await screen.findByRole('link');
  const user = userEvent.setup();
  await user.selectOptions(screen.getByRole('combobox', { name: 'Progress' }), 'COMPLETED');
  expect(screen.queryByRole('link')).toBeNull();
  await user.click(screen.getByText('Clear filters'));
  await user.type(screen.getByRole('searchbox'), 'x');
  expect(screen.queryByRole('link')).toBeNull();
  await user.clear(screen.getByRole('searchbox'));
  expect(screen.getByRole('link').textContent).toBe(lesson.title);
});

it('reconciles a lost removal acknowledgement without retrying a committed change', async () => {
  const { binary } = setup([lesson]);
  const remove = binary.getMockImplementation()!;
  binary.mockImplementationOnce(async () => {
    await remove();
    throw new HttpError(0, 'NETWORK', 'lost');
  });
  await userEvent.click(await screen.findByText('Remove from saved'));
  await screen.findByText(/Save a lesson from/);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(binary).toHaveBeenCalledTimes(1);
});

it('retries an uncommitted removal and never calls the private deletion endpoint', async () => {
  const { binary } = setup([lesson]);
  binary.mockRejectedValueOnce(new Error('hidden'));
  await userEvent.click(await screen.findByText('Remove from saved'));
  await userEvent.click(await screen.findByText('Try again'));
  await screen.findByText(/Save a lesson from/);
  expect(binary.mock.calls).toEqual(Array(2).fill([path + '/' + id + '/save', { method: 'DELETE' }]));
});

it('does not restore private cache data when logout interrupts a write', async () => {
  const { binary, controller, client, request } = setup([lesson]);
  binary.mockImplementationOnce(async () => {
    controller.abort();
    client.clear();
  });
  await userEvent.click(await screen.findByText('Remove from saved'));
  expect(request).toHaveBeenCalledTimes(2);
  expect(client.getQueryData(['learner', 'me', 'lessons', 'mine'])).toBeUndefined();
  expect(client.getQueryData(['learner', 'me', 'lessons', 'save', id])).toBeUndefined();
});

it('offers creation with an empty library', async () => {
  setup([]);
  await screen.findByText(/Save a lesson from/);
  expect(screen.getByRole('button', { name: 'Create lesson' })).toBeTruthy();
});

it.each(['RUNNING', 'FAILED', 'RETRY_WAIT', 'QUEUED'])('links a %s creation to management', async state => {
  setup([{ ...lesson, origin: 'CREATED', saved: false, state }]);
  expect((await screen.findByRole('link')).getAttribute('href')).toBe('/lessons/personal/' + id);
});

it('combines private and saved lessons in playlist order and filters by folder and tag', async () => {
  const user = userEvent.setup();
  const { organization } = setup([lesson, { ...lesson, id: privateId, origin: 'CREATED', title: 'Private' }]);
  await screen.findAllByText('Organize');
  for (const index of [0, 1]) {
    await user.click(screen.getAllByText('Organize')[index]);
    await user.type(screen.getByRole('textbox', { name: 'Playlists' }), 'Daily');
    if (!index) {
      await user.type(screen.getByRole('textbox', { name: 'Folder' }), 'Work');
      await user.type(screen.getByRole('textbox', { name: 'Tags' }), 'B1{enter} B1');
    }
    await user.click(screen.getByText('Save changes'));
    await waitFor(() => expect(screen.queryByText('Save changes')).toBeNull());
  }
  const choose = (name: string, value: string) => user.selectOptions(screen.getByRole('combobox', { name }), value);
  await choose('Playlists', 'Daily');
  await user.click(screen.getAllByText('Move up')[1]);
  await waitFor(() => expect(screen.getAllByRole('listitem')[0].textContent).toContain(lesson.title));
  expect(organization).toEqual({ revision: 3, items: [
    { lessonId: id, folder: '', tags: [], playlists: ['Daily'] },
    { lessonId: privateId, folder: 'Work', tags: ['B1'], playlists: ['Daily'] },
  ] });
  await choose('Folder', 'Work');
  await choose('Tags', 'B1');
  expect(screen.queryByText(lesson.title)).toBeNull();
  expect(screen.getByText('Private')).toBeTruthy();
});

it('rejects stale edits and reloads the latest revision before another save', async () => {
  const user = userEvent.setup();
  const { organization } = setup([lesson]);
  await user.click(await screen.findByText('Organize'));
  organization.revision++;
  await user.type(screen.getByLabelText('Folder'), 'Old');
  await user.click(screen.getByText('Save changes'));
  await user.click(await screen.findByText('Reload library'));
  expect(organization.items).toEqual([]);
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  await user.click(screen.getByText('Organize'));
  await user.type(screen.getByLabelText('Folder'), 'New');
  await user.click(screen.getByText('Save changes'));
  await screen.findByRole('combobox', { name: 'Folder' });
  expect(organization.revision).toBe(2);
});

it('polls a pending creation until it can be opened for practice', async () => {
  vi.useFakeTimers();
  try {
    const { request } = setup([{ ...lesson, state: 'RUNNING', origin: 'CREATED' }]);
    await act(() => vi.advanceTimersByTimeAsync(50));
    expect(screen.getByRole('link').getAttribute('href')).toBe('/lessons/personal/' + id);
    request.mockResolvedValueOnce({ items: [{ ...lesson, origin: 'CREATED' }] });
    await act(() => vi.advanceTimersByTimeAsync(5100));
    expect(screen.getByRole('link', { name: lesson.title }).getAttribute('href')).toBe('/lessons/' + id);
    await act(() => vi.advanceTimersByTimeAsync(10000));
    expect(request.mock.calls.filter(([url]) => url === path)).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});
