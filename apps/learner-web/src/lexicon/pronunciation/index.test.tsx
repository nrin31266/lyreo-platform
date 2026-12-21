import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { HttpError } from '@/api/client';
import { i18n } from '@/i18n';
import { claimAudio } from '@/media/focus';
import type { LexiconEntry, LexiconRecording } from '../types';
import { Pronunciations } from './index';

let lifetime: AbortController;
const request = vi.fn();
const binary = vi.fn();
vi.mock('@/auth/gate', () => ({ useLearner: () => ({ api }) }));
let api: { signal: AbortSignal; request: typeof request; binary: typeof binary };

const base = '/api/v1/lexicon/entry/pronunciations/';
function recording(id: string, region: string): LexiconRecording {
  return {
    id, regions: [region], itemId: null, accent: null, tags: [], audioFile: id + '.mp3',
    audioUrl: 'https://example.org/direct.mp3', audioEndpoint: base + id + '/audio', assetId: null,
    sourceUrl: null, pronunciationContext: { source: 'enwiktionary' }, ipa: null,
  };
}

const entry: LexiconEntry = {
  id: 'entry', headwordId: 'head', canonicalForm: 'read', normalizedForm: 'read', type: 'WORD',
  language: 'en', readingModes: ['en-en'], sourceMetadataJson: null, licenseText: null,
  items: [], forms: [], senses: [], pronunciations: [], translations: [],
  pronunciationVariants: [
    { id: 'a', form: 'read', notation: '/ɹiːd/', notationSystem: 'IPA', usage: 'present',
      scopeStatus: 'EXPLICIT', partOfSpeech: 'verb', regions: ['UK', 'US'],
      recordings: [recording('one', 'UK'), recording('two', 'US')] },
    { id: 'b', form: 'read', notation: null, notationSystem: 'SOURCE', usage: null, scopeStatus: 'UNSPECIFIED',
      partOfSpeech: 'noun', regions: ['AU'], recordings: [{ ...recording('three', 'AU'), audioEndpoint: null }] },
    { id: 'c', form: 'read', notation: '/ɹɛd/', notationSystem: 'IPA', usage: 'past', scopeStatus: 'EXPLICIT',
      partOfSpeech: 'verb', regions: ['US'], recordings: [] },
  ],
};
const descriptor = {
  audioEndpoint: base + 'one/audio', audioVersion: 'a'.repeat(64),
  attribution: { title: 'Read aloud', author: 'Reader', credit: 'Source credit', licenseName: 'CC BY 4.0',
    licenseUrl: 'http://creativecommons.org/licenses/by/4.0/', sourcePage: 'https://commons.wikimedia.org/wiki/File:Read.mp3',
    sourceRevision: '314', modified: true },
};

const first = () => screen.getByRole('button', { name: /^Play recording 1 · UK/ });
beforeEach(() => {
  lifetime = new AbortController();
  api = { signal: lifetime.signal, request, binary };
  request.mockReset().mockResolvedValue(descriptor);
  binary.mockReset().mockResolvedValue({
    status: 200, blob: new Blob(['audio'], { type: 'audio/mpeg' }), headers: new Headers(),
  });
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn(() => 'blob:recording');
    static revokeObjectURL = vi.fn();
  });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  await i18n.changeLanguage('en');
});

it('preserves source variants, scope and missing recordings without fetching ahead', () => {
  render(<Pronunciations entry={entry} />);
  screen.getByText('verb · present');
  screen.getByText('verb · past');
  expect(screen.queryByText('noun')).toBeNull();
  screen.getByText('No transcription');
  screen.getByText('AU · Recording unavailable');
  screen.getByText('US · Recording unavailable');
  expect(screen.getAllByRole('button')).toHaveLength(2);
  expect(request).not.toHaveBeenCalled();
  expect(binary).not.toHaveBeenCalled();
});

it('plays the exact protected source, supports pause/resume and shows HTTPS attribution links', async () => {
  render(<Pronunciations entry={entry} />);
  fireEvent.click(first());
  const pause = await screen.findByRole('button', { name: /^Pause recording 1/ });
  expect(request).toHaveBeenCalledWith(base + 'one/playback', expect.objectContaining({ signal: expect.any(AbortSignal) }));
  expect(binary).toHaveBeenCalledWith(base + 'one/audio', expect.objectContaining({ headers: { Range: 'bytes=0-' } }));
  fireEvent.click(screen.getAllByText('Recording details')[0]);
  screen.getByText('Source credit');
  screen.getByText('Modified recording');
  screen.getByText('Source revision 314');
  expect(screen.getByText('License').getAttribute('href')).toBe('https://creativecommons.org/licenses/by/4.0/');
  expect(screen.getByText('Original file').getAttribute('href')).toBe(descriptor.attribution.sourcePage);
  fireEvent.click(pause);
  fireEvent.click(first());
  await screen.findByRole('button', { name: /^Pause recording 1/ });
  expect(binary).toHaveBeenCalledOnce();
  act(() => { claimAudio(() => {})(); });
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:recording');
  first();
});

it('discards late descriptors on switching region and never substitutes for a missing source', async () => {
  let resolve!: (descriptor: unknown) => void;
  request.mockReturnValueOnce(new Promise(done => { resolve = done; }))
    .mockRejectedValueOnce(new HttpError(404, 'AUDIO_SOURCE_NOT_FOUND', 'ref-06'));
  render(<Pronunciations entry={entry} />);
  fireEvent.click(first());
  fireEvent.click(screen.getByRole('button', { name: /Play recording 2 · US/ }));
  await screen.findByText('Reference ref-06');
  expect(request.mock.calls[0][1].signal.aborted).toBe(true);
  await act(async () => resolve(descriptor));
  expect(binary).not.toHaveBeenCalled();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});

it('rejects mismatched descriptor paths and unsafe attribution links', async () => {
  request.mockResolvedValueOnce({ ...descriptor, audioEndpoint: base + 'two/audio' })
    .mockResolvedValueOnce({ ...descriptor, attribution: {
      ...descriptor.attribution, licenseUrl: 'javascript:bad()', sourcePage: 'https://commons.wikimedia.org.evil.test/',
    } });
  render(<Pronunciations entry={entry} />);
  fireEvent.click(first());
  await screen.findByRole('alert');
  expect(binary).not.toHaveBeenCalled();
  fireEvent.click(first());
  await screen.findByRole('button', { name: /^Pause recording/ });
  expect(screen.queryByText('Original file')).toBeNull();
  expect(screen.queryByText('License')).toBeNull();
});

it('retries blocked audio on a direct gesture, releasing its URL on session end', async () => {
  await i18n.changeLanguage('vi');
  vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'));
  render(<Pronunciations entry={entry} />);
  const button = screen.getByRole('button', { name: /^Phát bản ghi 1/ });
  fireEvent.click(button);
  await screen.findByText(/Nhấn Phát lần nữa/);
  fireEvent.click(button);
  await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(2));
  expect(binary).toHaveBeenCalledOnce();
  act(() => lifetime.abort());
  expect(URL.revokeObjectURL).toHaveBeenCalledOnce();
});

it('honors preparation cooldown and cancels cleanly when closing during download', async () => {
  vi.useFakeTimers();
  try {
    request.mockRejectedValueOnce(new HttpError(503, 'AUDIO_PREPARATION_BUSY', 'ref-06', 2));
    binary.mockReturnValueOnce(new Promise(() => {}));
    const view = render(<Pronunciations entry={entry} />);
    await act(async () => { fireEvent.click(first()); });
    expect(first().hasAttribute('disabled')).toBe(true);
    act(() => vi.advanceTimersByTime(1000));
    act(() => vi.advanceTimersByTime(1000));
    expect(first().hasAttribute('disabled')).toBe(false);
    await act(async () => { fireEvent.click(first()); });
    view.unmount();
    expect(binary.mock.calls[0][1].signal.aborted).toBe(true);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});
