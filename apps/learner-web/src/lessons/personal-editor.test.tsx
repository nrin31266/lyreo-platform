import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { HttpError } from '@/api/errors';
import type { PlaybackProps } from '@/media/types';
import { Component } from './personal';

const player = { positionMs: 1200, seek: vi.fn(), play: vi.fn(), setLoop: vi.fn(), setStopAt: vi.fn() };
vi.mock('@/media/youtube', async () => {
  const { useEffect } = await import('react');
  return { YouTubePlayer: ({ onController }: PlaybackProps) => {
    useEffect(() => { onController?.({ ...player, durationMs: 90000, playing: false, rate: 1, rates: [1],
      pause: vi.fn(), loop: null, setRate: vi.fn() }); }, [onController]);
    return null;
  } };
});

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('previews both edges, keeps the same key on retry and rotates it for another selection', async () => {
  await i18n.changeLanguage('en');
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  const keys: string[] = [];
  const api = {
    signal: new AbortController().signal,
    async request(path: string, init: { method?: string; idempotencyKey: string }) {
      if (path.endsWith('/inspect')) return { title: 'Clip', durationMs: 90000, videoId: 'QAcreate008', embedAllowed: true };
      if (init.method === 'POST') {
        keys.push(init.idempotencyKey);
        throw new HttpError(0, 'NETWORK');
      }
      return { items: [], remaining: 1, dailyLimit: 2 };
    },
  };
  render(<QueryClientProvider client={new QueryClient()}>
    <MemoryRouter initialEntries={['/lessons/create']}><Routes>
      <Route element={<Outlet context={{ api, me: { id: 'learner' } }} />}>
        <Route path="/lessons/create" element={<Component />} />
      </Route>
    </Routes></MemoryRouter>
  </QueryClientProvider>);
  fireEvent.change(screen.getByLabelText('YouTube link'), { target: { value: 'youtu.be/QAcreate008' } });
  fireEvent.click(screen.getByText('Check video'));
  fireEvent.click(await screen.findByText('Start here'));
  expect(screen.getByDisplayValue('0:01.200')).toBeTruthy();
  fireEvent.click(screen.getByText('Play first 3s'));
  expect(player.setStopAt).toHaveBeenLastCalledWith(4200);
  expect(player.seek).toHaveBeenLastCalledWith(1200);
  fireEvent.click(screen.getByText('Play last 3s'));
  expect(player.setStopAt).toHaveBeenLastCalledWith(90000);
  expect(player.seek).toHaveBeenLastCalledWith(87000);
  expect(player.play).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByText('Create lesson'));
  fireEvent.click(await screen.findByText('Try again'));
  await screen.findByText('Try again');
  expect(keys).toEqual([expect.any(String), keys[0]]);
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '1:00' } });
  fireEvent.click(screen.getByText('Create lesson'));
  await screen.findByText('Try again');
  expect(keys).toHaveLength(3);
  expect(keys[2]).not.toBe(keys[0]);
});
