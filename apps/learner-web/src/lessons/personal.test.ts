import { expect, it, vi } from 'vitest';
import { ApiClient } from '@/api/client';
import { cancelPersonalLesson, createPersonalLesson, extractYouTubeLink, formatClockMs, parseClockMs, validClip } from './personal-api';

const id = 'QAcreate008';
const link = 'https://youtu.be/' + id;
it.each(['youtu.be/' + id, 'www.youtube.com/watch?v=' + id + '&si=discard',
  'http://m.youtube.com/shorts/' + id, 'youtube-nocookie.com/embed/' + id, 'youtube.com/live/' + id])(
  'canonicalizes %s and discards tracking', raw => expect(extractYouTubeLink(raw)).toBe(link));
it.each(['youtu.be/x', 'youtu.be:9090/' + id, 'https://user@youtu.be/' + id, 'https://youtu.be.example/' + id,
  'youtube.com/watch?v=' + id + '&v=' + id, 'youtu.be/' + id + '/x', 'ftp://youtu.be/' + id])(
  'rejects %s', raw => expect(extractYouTubeLink(raw)).toBe(''));
it.each([0, 123, 1500, 31200, 720000, 7200000])('round trips %i ms', ms => {
  expect(parseClockMs(formatClockMs(ms))).toBe(ms);
});
it('keeps partial input invalid and enforces duration at millisecond precision', () => {
  expect(parseClockMs('1:60')).toBeNaN();
  expect(parseClockMs('1:0')).toBeNaN();
  expect(parseClockMs('0:01,2')).toBe(1200);
  for (const length of [29999, 30000, 720000, 720001]) {
    expect(validClip(123, 123 + length, 800000)).toBe([30000, 720000].includes(length));
  }
  expect(validClip(123, 30123, 30122)).toBe(false);
  expect(validClip(-1, 30000, 30000)).toBe(false);
});

it('uses the supplied intent key and accepts an empty cancellation response', async () => {
  const api = new ApiClient({ token: async () => 'fixture', expire: vi.fn(), signal: new AbortController().signal });
  const key = crypto.randomUUID();
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ id: key }, { status: 202 }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }));
  vi.stubGlobal('fetch', fetcher);
  try {
    expect(await createPersonalLesson(api, link, 0, 30000, key)).toEqual({ id: key });
    expect(fetcher.mock.calls[0][1].headers.get('Idempotency-Key')).toBe(key);
    await cancelPersonalLesson(api, key);
    expect(fetcher.mock.calls[1][0].pathname).toBe('/api/v1/lessons/mine/' + key + '/cancel');
  } finally { vi.unstubAllGlobals(); }
});
