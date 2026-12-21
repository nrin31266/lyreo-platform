import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@/i18n';
import { claimAudio } from '@/media/focus';
import type { Playback } from '@/media/types';
import { YouTubePlayer } from './index';

const videoId = 'M7lc1UVf-VE';
const props = { videoId, sourceStartMs: 10500, sourceEndMs: 20500 };
type Settings = ConstructorParameters<NonNullable<Window['YT']>['Player']>[1];
let settings: Settings;
let resize: () => void;
let visibility: (ratio: number) => void;
let width = 350;

function fakeAPI() {
  const iframe = {
    destroy: vi.fn(), playVideo: vi.fn(), pauseVideo: vi.fn(), cueVideoById: vi.fn(),
    getCurrentTime: vi.fn(() => 10.5), getDuration: () => 90, getAvailablePlaybackRates: vi.fn((): number[] | undefined => [0.75, 1, 1.5]),
    getPlaybackRate: vi.fn((): number | undefined => 1), setPlaybackRate: vi.fn(), seekTo: vi.fn(),
  };
  vi.stubGlobal('YT', { Player: class {
    constructor(_node: HTMLElement, options: Settings) {
      settings = options;
      return iframe;
    }
  } });
  return iframe;
}

beforeEach(() => {
  vi.useFakeTimers();
  width = 350;
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      visibility = ratio => callback([{ intersectionRatio: ratio } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
    }
    observe() { visibility(1); }
    disconnect() {}
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function setup() {
  const iframe = fakeAPI();
  let player: Playback | null = null;
  const onController = (value: Playback | null) => { player = value; };
  const view = render(<YouTubePlayer {...props} defaultRate={0.75} onController={onController} />);
  await act(async () => {});
  const { events } = settings;
  const state = (data: number) => act(() => events.onStateChange({ data }));
  act(() => events.onReady());
  state(5);
  return { iframe, events, state, view, current: () => player! };
}

it('cues fractional absolute times without autoplay and stops at the clip boundary after seeking', async () => {
  const { state, iframe, current } = await setup();
  expect(settings.playerVars).toEqual({ origin: location.origin, autoplay: 0, controls: 1, playsinline: 1 });
  expect(iframe.cueVideoById).toHaveBeenCalledWith({ videoId, startSeconds: 10.5, endSeconds: 20.5 });
  expect(current().durationMs).toBe(10000);
  act(() => current().seek(1200));
  expect(iframe.cueVideoById).toHaveBeenLastCalledWith({ videoId, startSeconds: 11.7, endSeconds: 20.5 });
  expect(iframe.playVideo).not.toHaveBeenCalled();
  expect(iframe.seekTo).not.toHaveBeenCalled();
  act(() => current().play());
  iframe.getCurrentTime.mockReturnValue(11.7);
  state(1);
  act(() => current().seek(6000));
  expect(iframe.seekTo).toHaveBeenCalledWith(16.5, true);
  iframe.getCurrentTime.mockReturnValue(20.6);
  act(() => vi.advanceTimersByTime(800));
  expect(current().positionMs).toBe(10000);
  expect(iframe.pauseVideo).toHaveBeenCalledOnce();
});

it('honors confirmed rates, loops A–B and pauses at a requested sentence end', async () => {
  const { state, iframe, events, current } = await setup();
  expect(iframe.setPlaybackRate).toHaveBeenCalledWith(0.75);
  current().setRate(1.25);
  expect(iframe.setPlaybackRate).toHaveBeenCalledOnce();
  expect(current().rate).toBe(1);
  iframe.getPlaybackRate.mockReturnValue(0.75);
  act(() => events.onPlaybackRateChange());
  expect(current().rate).toBe(0.75);
  state(1);
  act(() => current().setLoop({ startMs: 1000, endMs: 3000 }));
  iframe.getCurrentTime.mockReturnValue(13.6);
  act(() => vi.advanceTimersByTime(700));
  expect(iframe.seekTo).toHaveBeenCalledTimes(2);
  expect(iframe.seekTo).toHaveBeenLastCalledWith(11.5, true);
  current().setStopAt(2000);
  act(() => vi.advanceTimersByTime(700));
  expect(iframe.pauseVideo).toHaveBeenCalledOnce();
});

it('yields to other audio and pauses when offscreen or hidden, with no automatic resume', async () => {
  const { state, iframe, current } = await setup();
  const stopOther = vi.fn();
  claimAudio(stopOther);
  state(1);
  expect(stopOther).toHaveBeenCalledOnce();
  const release = claimAudio(stopOther);
  expect(iframe.pauseVideo).toHaveBeenCalledOnce();
  release();
  state(1);
  act(() => visibility(0));
  expect(current().playing).toBe(false);
  act(() => visibility(1));
  expect(iframe.playVideo).not.toHaveBeenCalled();
  state(1);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  expect(iframe.pauseVideo).toHaveBeenCalledTimes(3);
});

it('destroys the previous player, drops stale events and releases polling on source change', async () => {
  const { state, iframe, view, events, current } = await setup();
  state(1);
  const stale = current();
  view.rerender(<YouTubePlayer {...props} videoId="bHQqvYy5KYo" />);
  await act(async () => {});
  expect(current()).toBeNull();
  expect(iframe.destroy).toHaveBeenCalledOnce();
  events.onError({ data: 153 });
  stale.play();
  expect(iframe.playVideo).not.toHaveBeenCalled();
  expect(screen.queryByRole('alert')).toBeNull();
  view.unmount();
  expect(iframe.destroy).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('offers manual playback when blocked and recovery for embed errors', async () => {
  const { events, iframe, state } = await setup();
  act(() => events.onAutoplayBlocked());
  expect(screen.getByRole('alert').textContent).toMatch(/Press Play/);
  state(1);
  expect(screen.queryByRole('alert')).toBeNull();
  act(() => events.onError({ data: 153 }));
  expect(screen.getByRole('alert').textContent).toMatch(/verify this site/);
  expect(iframe.destroy).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await act(async () => {});
  act(() => settings.events.onError({ data: 101 }));
  expect(screen.getByRole('alert').textContent).toMatch(/cannot be embedded/);
});

it('does not embed below minimum width, and recovers when the API script fails', async () => {
  width = 199;
  render(<YouTubePlayer {...props} />);
  expect(screen.getByRole('status').textContent).toMatch(/Widen/);
  expect(window.onYouTubeIframeAPIReady).toBeUndefined();
  width = 320;
  act(() => resize());
  const script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]')!;
  await act(async () => { fireEvent.error(script); });
  expect(script.isConnected).toBe(false);
  expect(window.onYouTubeIframeAPIReady).toBeUndefined();
  fakeAPI();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await act(async () => {});
  act(() => settings.events.onReady());
  expect(screen.queryByRole('alert')).toBeNull();
});

it('releases the pending shared script once its last player leaves', () => {
  const first = render(<YouTubePlayer {...props} />);
  const second = render(<YouTubePlayer {...props} />);
  const scripts = document.querySelectorAll('script[src="https://www.youtube.com/iframe_api"]');
  expect(scripts).toHaveLength(1);
  first.unmount();
  expect(scripts[0].isConnected).toBe(true);
  second.unmount();
  expect(scripts[0].isConnected).toBe(false);
  expect(window.onYouTubeIframeAPIReady).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it('restarts an active loop at the end of a clip, but never after losing visibility', async () => {
  const { state, iframe, current } = await setup();
  state(1);
  act(() => current().setLoop({ startMs: 0, endMs: 10000 }));
  state(0);
  expect(iframe.seekTo).toHaveBeenCalledWith(10.5, true);
  state(1);
  act(() => visibility(0.3));
  state(0);
  expect(iframe.seekTo).toHaveBeenCalledOnce();
});

it('keeps controls usable before iframe metadata is available and applies a supported default on play', async () => {
  const iframe = fakeAPI();
  iframe.getAvailablePlaybackRates.mockReturnValueOnce(undefined);
  iframe.getPlaybackRate.mockReturnValueOnce(undefined);
  render(<YouTubePlayer {...props} defaultRate={0.75} />);
  await act(async () => {});
  act(() => settings.events.onReady());
  expect(screen.queryByRole('combobox')).toBeNull();
  act(() => settings.events.onStateChange({ data: 5 }));
  expect(screen.getByRole('combobox').hasAttribute('disabled')).toBe(true);
  expect(iframe.playVideo).not.toHaveBeenCalled();
  act(() => settings.events.onStateChange({ data: 1 }));
  expect(iframe.setPlaybackRate).toHaveBeenCalledWith(0.75);
  expect(screen.getByRole('combobox').hasAttribute('disabled')).toBe(false);
});
