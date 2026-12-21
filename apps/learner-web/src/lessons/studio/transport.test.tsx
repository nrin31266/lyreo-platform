import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import '@/i18n';
import type { Playback } from '@/media/types';
import type { LessonSentence } from '../types';
import { useTransport } from './transport';

afterEach(() => { cleanup(); vi.useRealTimers(); });

const sentences = [
  { id: 'a', audioStartMs: 200, audioEndMs: 800, words: [] },
  { id: 'b', audioStartMs: null, audioEndMs: null, words: [] },
  { id: 'c', audioStartMs: null, audioEndMs: null, words: [{ startMs: 1200, endMs: 1800 }] },
] as LessonSentence[];

function setup(auto = false) {
  const player: Playback = {
    positionMs: 200, durationMs: 2000, rate: 1, rates: [1.5, 1, 1.25], playing: false, loop: null,
    setLoop: vi.fn(loop => update({ loop })), setStopAt: vi.fn(), setRate: vi.fn(rate => update({ rate })),
    play: vi.fn(() => update({ playing: true })), pause: vi.fn(() => update({ playing: false })),
    seek: vi.fn(positionMs => update({ positionMs })),
  };
  let update: (changes: Partial<Playback>) => void;
  function Harness() {
    const [state, setState] = useState(player);
    update = changes => setState(old => ({ ...old, ...changes }));
    const { controls, activeId, selectedId, onSeek } = useTransport(sentences, state, auto);
    return <><input aria-label="search" /><output>{activeId ?? '-'}/{selectedId}</output>
      <button onClick={() => onSeek(sentences[0], 400)}>Word</button>{controls}</>;
  }
  const { unmount } = render(<Harness />);
  return { player, unmount, finish: () => act(() => update({ playing: false, positionMs: 800 })) };
}

it('tracks gaps, skips untimed lines, seeks to words and respects editable controls', () => {
  const { player, finish } = setup();
  expect(player.setStopAt).toHaveBeenLastCalledWith(800);
  finish();
  screen.getByText('-/a');
  fireEvent.keyDown(screen.getByLabelText('search'), { key: 'ArrowRight' });
  expect(player.seek).not.toHaveBeenCalled();
  fireEvent.keyDown(window, { key: 'ArrowRight' });
  screen.getByText('c/c');
  expect(player.seek).toHaveBeenLastCalledWith(1200);
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  screen.getByText('a/a');
  fireEvent.click(screen.getByText('Word'));
  expect(player.seek).toHaveBeenLastCalledWith(400);
});

it('re-arms stops after speaking time, caps acceleration and cancels pending replay on exit', () => {
  vi.useFakeTimers();
  const { player, finish, unmount } = setup(true);
  expect(player.setStopAt).toHaveBeenLastCalledWith(null);
  fireEvent.keyDown(window, { key: 'l' });
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('checkbox'));
  finish();
  act(() => vi.advanceTimersByTime(1999));
  expect(player.play).toHaveBeenCalledTimes(1);
  act(() => vi.advanceTimersByTime(1));
  expect(player.setRate).toHaveBeenLastCalledWith(1.25);
  expect(player.setStopAt).toHaveBeenLastCalledWith(800);
  for (let i = 0; i < 2; i++) {
    finish();
    act(() => vi.advanceTimersByTime(2000));
  }
  expect(player.setRate).toHaveBeenCalledTimes(2);
  expect(player.setRate).toHaveBeenLastCalledWith(1.5);
  finish();
  unmount();
  act(() => vi.advanceTimersByTime(2000));
  expect(player.play).toHaveBeenCalledTimes(4);
  expect(player.setLoop).toHaveBeenLastCalledWith(null);
  expect(player.setStopAt).toHaveBeenLastCalledWith(null);
});
