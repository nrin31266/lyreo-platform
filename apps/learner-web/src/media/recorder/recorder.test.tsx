import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { i18n } from '@/i18n';
import { claimAudio } from '@/media/focus';
import { Recorder } from './index';

class FakeRecorder extends EventTarget {
  static isTypeSupported = (type: string) => type === 'audio/webm;codecs=opus';
  state = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    queueMicrotask(() => {
      this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob(['test']) }));
      this.dispatchEvent(new Event('stop'));
    });
  }
}

beforeEach(async () => {
  await i18n.changeLanguage('en');
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:local');
    static revokeObjectURL = vi.fn();
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const button = (name: string) => screen.getByRole('button', { name });
const click = (name: string) => fireEvent.click(button(name));

function setup(maxBytes = 1024) {
  const track = Object.assign(new EventTarget(), {
    getSettings: () => ({ deviceId: 'usb' }), stop: vi.fn(), readyState: 'live',
  });
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const media = Object.assign(new EventTarget(), {
    getUserMedia: vi.fn(async () => stream),
    enumerateDevices: vi.fn(async () => [{ kind: 'audioinput', deviceId: 'usb', label: 'USB mic' }]),
  });
  const permission = Object.assign(new EventTarget(), { state: 'granted' });
  vi.stubGlobal('navigator', { mediaDevices: media, permissions: { query: async () => permission } });
  const recorded = vi.fn();
  const view = render(<Recorder maxSeconds={5} maxBytes={maxBytes} onRecorded={recorded} />);
  return { track, media, stream, permission, view, recorded };
}

it('only records on request, accepts an input choice, replays exclusively, then revokes the URL', async () => {
  const { media, track, recorded } = setup();
  await screen.findByRole('option', { name: 'USB mic' });
  expect(media.getUserMedia).not.toHaveBeenCalled();
  const stopOther = vi.fn();
  claimAudio(stopOther);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'usb' } });
  click('Start recording');
  expect(stopOther).toHaveBeenCalledOnce();
  expect(media.getUserMedia).toHaveBeenCalledWith({ audio: { deviceId: { exact: 'usb' } } });
  await screen.findByRole('button', { name: 'Stop recording' });
  click('Stop recording');
  expect(track.stop).toHaveBeenCalled();
  await screen.findByRole('button', { name: 'Play recording' });
  expect(recorded).toHaveBeenCalledWith(expect.objectContaining({ type: 'audio/webm;codecs=opus', size: 4 }));
  click('Play recording');
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledOnce();
  act(() => { claimAudio(() => {})(); });
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  click('Delete recording');
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
  expect(recorded).toHaveBeenLastCalledWith(null);
});

it('stops tracks supplied after the user canceled the browser permission request', async () => {
  const { media, track, stream, recorded } = setup();
  let grant!: (value: typeof stream) => void;
  media.getUserMedia.mockImplementationOnce(() => new Promise(resolve => { grant = resolve; }));
  click('Start recording');
  click('Cancel recording');
  await act(async () => grant(stream));
  expect(track.stop).toHaveBeenCalled();
  expect(recorded).not.toHaveBeenCalled();
});

it.each(['hidden', 'revoked', 'ended', 'removed', 'unmount', 'interrupted'])('discards interrupted takes on %s', async event => {
  const { media, track, permission, recorded, view } = setup();
  click('Start recording');
  await screen.findByRole('button', { name: 'Stop recording' });
  await act(async () => {
    if (event === 'hidden') {
      vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      document.dispatchEvent(new Event('visibilitychange'));
    } else if (event === 'revoked') {
      permission.state = 'denied';
      permission.dispatchEvent(new Event('change'));
    } else if (event === 'removed') {
      media.enumerateDevices.mockResolvedValue([]);
      media.dispatchEvent(new Event('devicechange'));
    } else if (event === 'unmount') view.unmount();
    else if (event === 'interrupted') claimAudio(() => {})();
    else track.dispatchEvent(new Event('ended'));
  });
  expect(track.stop).toHaveBeenCalled();
  expect(recorded).not.toHaveBeenCalled();
  expect(URL.createObjectURL).not.toHaveBeenCalled();
});

it('rejects an oversized final chunk before publishing a take', async () => {
  const { recorded } = setup(3);
  click('Start recording');
  await screen.findByRole('button', { name: 'Stop recording' });
  click('Stop recording');
  expect((await screen.findByRole('alert')).textContent).toContain('size limit');
  expect(recorded).not.toHaveBeenCalled();
});

it('guides users when permission is denied and supports a manual retry', async () => {
  const { media } = setup();
  media.getUserMedia.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  click('Start recording');
  expect((await screen.findByRole('alert')).textContent).toContain('site settings');
  click('Start recording');
  await screen.findByRole('button', { name: 'Stop recording' });
});

it('stops automatically at the limit and releases the finalized clip when leaving', async () => {
  const { view, recorded, track } = setup();
  vi.useFakeTimers();
  await act(async () => { click('Start recording'); });
  await act(async () => vi.advanceTimersByTimeAsync(5000).then(() => {}));
  expect(track.stop).toHaveBeenCalled();
  expect(recorded).toHaveBeenCalledOnce();
  view.unmount();
  expect(URL.revokeObjectURL).toHaveBeenCalled();
  expect(recorded).toHaveBeenLastCalledWith(null);
});

it('offers listening instead when the browser has no supported codec', async () => {
  vi.spyOn(FakeRecorder, 'isTypeSupported').mockReturnValue(false);
  const { media } = setup();
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('continue listening'));
  expect(media.getUserMedia).not.toHaveBeenCalled();
});

it('meters signal without a speaker connection and closes the analyser on stop', async () => {
  const close = vi.fn(async () => {});
  const connect = vi.fn();
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    createMediaStreamSource() { return { connect }; }
    createAnalyser() { return { getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0.125) }; }
    resume = async () => {};
    close = close;
  });
  setup();
  vi.useFakeTimers();
  await act(async () => { click('Start recording'); });
  await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  expect(screen.getByRole('meter').getAttribute('aria-valuenow')).toBe('50');
  expect(connect).toHaveBeenCalledOnce();
  await act(async () => { click('Stop recording'); });
  expect(close).toHaveBeenCalledOnce();
});

it('keeps the take and restores the manual play action after a blocked playback', async () => {
  setup();
  click('Start recording');
  await screen.findByRole('button', { name: 'Stop recording' });
  click('Stop recording');
  await screen.findByRole('button', { name: 'Play recording' });
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  click('Play recording');
  await screen.findByRole('alert');
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  click('Play recording');
  expect(button('Pause recording')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});
