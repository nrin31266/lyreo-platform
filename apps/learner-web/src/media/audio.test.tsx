import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiClient, HttpError } from '@/api/client';
import '@/i18n';
import { AudioPlayer, protectedAudio } from './audio';
import { timestamp } from './controls';
import { claimAudio } from './focus';
import type { Playback } from './types';

let lifetime: AbortController;
let api: ApiClient;
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api }) }));

const path = '/api/v1/lessons/example/audio';
const sample = '/sample.wav';
const wav = new Blob(['RIFF'], { type: 'audio/wav' });
const complete = { blob: wav, status: 206, headers: new Headers({ 'Content-Range': 'bytes 0-3/4' }) };

beforeEach(() => {
  lifetime = new AbortController();
  api = new ApiClient({ signal: lifetime.signal, token: async () => 'test', expire: vi.fn() });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:test');
    static revokeObjectURL = vi.fn();
  });
  const media = HTMLMediaElement.prototype;
  vi.spyOn(media, 'duration', 'get').mockReturnValue(9);
  vi.spyOn(media, 'load').mockImplementation(() => {});
  vi.spyOn(media, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: true });
  });
  vi.spyOn(media, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    Object.defineProperty(this, 'paused', { configurable: true, value: false });
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function clip() {
  let current: Playback | null = null;
  const view = render(<AudioPlayer source={{ sample }} sourceStartMs={1200} sourceEndMs={5200}
    onController={value => { current = value; }} />);
  const audio = view.container.querySelector('audio')!;
  fireEvent.loadedMetadata(audio);
  return { audio, view, player: () => current! };
}

it('requires a complete authenticated range or a full audio response', async () => {
  const binary = vi.spyOn(api, 'binary').mockResolvedValueOnce(complete)
    .mockResolvedValueOnce({ blob: wav, status: 200, headers: new Headers() });
  const signal = new AbortController().signal;
  expect(await protectedAudio(api, path, signal)).toBe(wav);
  expect(binary).toHaveBeenCalledWith(path, { headers: { Range: 'bytes=0-' }, signal });
  expect(await protectedAudio(api, path, signal)).toBe(wav);
  for (const response of [
    { ...complete, headers: new Headers() },
    { ...complete, headers: new Headers({ 'Content-Range': 'bytes 0-3/400' }) },
    { ...complete, blob: new Blob(['html'], { type: 'text/html' }) },
    { ...complete, blob: new Blob([], { type: 'audio/wav' }) },
    { ...complete, blob: null, status: 304 },
  ]) {
    binary.mockResolvedValueOnce(response);
    await expect(protectedAudio(api, path, signal)).rejects.toMatchObject({ code: 'INVALID_AUDIO' });
  }
});

it('renders denied access with its reference and retries using a fresh request', async () => {
  const binary = vi.spyOn(api, 'binary').mockRejectedValueOnce(new HttpError(403, 'ACCESS_DENIED', 'ref-test'))
    .mockResolvedValueOnce(complete);
  render(<AudioPlayer source={{ path }} />);
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toContain('ref-test');
  expect(URL.createObjectURL).not.toHaveBeenCalled();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try again' })); });
  expect(binary).toHaveBeenCalledTimes(2);
  expect(binary.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(URL.createObjectURL).toHaveBeenCalledWith(wav);
});

it('discards stale loads on source changes and releases protected audio on logout', async () => {
  let finish!: (result: typeof complete) => void;
  const binary = vi.spyOn(api, 'binary').mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce(complete);
  const view = render(<AudioPlayer source={{ path }} />);
  view.rerender(<AudioPlayer source={{ path: '/api/v1/lessons/other/audio' }} />);
  await act(async () => finish(complete));
  expect(binary.mock.calls[0][1]?.signal?.aborted).toBe(true);
  expect(URL.createObjectURL).toHaveBeenCalledOnce();
  const audio = view.container.querySelector('audio')!;
  expect(audio.src).toBe('blob:test');
  act(() => lifetime.abort());
  expect(audio.hasAttribute('src')).toBe(false);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:test');
  view.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
});

it('seeks in clip milliseconds and exposes readable elapsed time without autoplay', () => {
  const { audio, player, view } = clip();
  expect(audio.play).not.toHaveBeenCalled();
  expect(audio.currentTime).toBe(1.2);
  expect(player().durationMs).toBe(4000);
  act(() => player().seek(1450));
  expect(audio.currentTime).toBe(2.65);
  expect(player().positionMs).toBe(1450);
  expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('0:01.4');
  expect(timestamp(65999)).toBe('1:05');
  act(() => player().seek(9000));
  expect(audio.currentTime).toBe(5.2);
  act(() => player().seek(-200));
  expect(audio.currentTime).toBe(1.2);
  act(() => player().setRate(1.25));
  act(() => player().setRate(9));
  expect(audio.playbackRate).toBe(1.25);
  view.unmount();
  expect(player()).toBeNull();
});

it('loops within clip bounds, then pauses precisely at a sentence stop', async () => {
  vi.useFakeTimers();
  const { audio, player } = clip();
  act(() => player().setLoop({ startMs: 500, endMs: 1700 }));
  expect(audio.currentTime).toBe(1.7);
  await act(async () => player().play());
  audio.currentTime = 2.95;
  act(() => vi.advanceTimersByTime(100));
  expect(audio.currentTime).toBe(1.7);
  act(() => player().setLoop(null));
  player().setStopAt(2000);
  audio.currentTime = 3.3;
  act(() => vi.advanceTimersByTime(100));
  expect(audio.currentTime).toBe(3.2);
  expect(player().playing).toBe(false);
  expect(player().positionMs).toBe(2000);
});

it('offers a manual retry for blocked playback and pauses when the page becomes hidden', async () => {
  const { audio, player } = clip();
  vi.mocked(audio.play).mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
  await act(async () => player().play());
  expect(screen.getByRole('alert').textContent).toContain('Press Play');
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Play' })); });
  expect(player().playing).toBe(true);
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  fireEvent(document, new Event('visibilitychange'));
  expect(audio.paused).toBe(true);
  expect(screen.queryByRole('alert')).toBeNull();
});

it('ignores obsolete releases even when a player reuses the same pause function', () => {
  const stop = vi.fn();
  const first = claimAudio(stop);
  const second = claimAudio(stop);
  first();
  expect(stop).not.toHaveBeenCalled();
  const other = vi.fn();
  const third = claimAudio(other);
  expect(stop).toHaveBeenCalledOnce();
  second();
  claimAudio(() => {})();
  expect(other).toHaveBeenCalledOnce();
  third();
});

it('never reclaims playback on a stale ended event after the microphone takes focus', async () => {
  const { audio, player } = clip();
  act(() => player().setLoop({ startMs: 0, endMs: 4000 }));
  await act(async () => player().play());
  const interruptRecording = vi.fn();
  let release!: () => void;
  act(() => { release = claimAudio(interruptRecording); });
  try {
    expect(player().playing).toBe(false);
    fireEvent.ended(audio);
    expect(audio.play).toHaveBeenCalledOnce();
    expect(interruptRecording).not.toHaveBeenCalled();
  } finally {
    release();
  }
});

it('clears the exposed controller and stops playback immediately on session abort', async () => {
  const { audio, player } = clip();
  const previous = player();
  await act(async () => previous.play());
  act(() => lifetime.abort());
  expect(audio.paused).toBe(true);
  expect(player()).toBeNull();
  previous.play();
  expect(audio.play).toHaveBeenCalledOnce();
});

it('rejects an offset outside the file rather than exposing controls with a negative duration', () => {
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockReturnValue(1);
  const { player } = clip();
  expect(player()).toBeNull();
  expect(screen.queryByRole('slider')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('This audio can’t be played');
});

it('pauses once at a sentence boundary even when it is also the loop end', async () => {
  vi.useFakeTimers();
  const { audio, player } = clip();
  act(() => player().setLoop({ startMs: 100, endMs: 800 }));
  player().setStopAt(800);
  await act(async () => player().play());
  audio.currentTime = 2.05;
  act(() => vi.advanceTimersByTime(100));
  expect(player().playing).toBe(false);
  expect(audio.currentTime).toBe(2);
  await act(async () => player().play());
  audio.currentTime = 2.05;
  act(() => vi.advanceTimersByTime(100));
  expect(audio.currentTime).toBe(1.3);
  expect(player().playing).toBe(true);
});
