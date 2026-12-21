import { expect, it, vi } from 'vitest';
import { constraintsPath, submitPath, submitShadowing } from './shadowing-api';

it('keeps revision and sentence boundaries in shadowing endpoints and multipart upload', async () => {
  expect(constraintsPath('l', 'a', 's', 7)).toBe('/api/v1/lessons/l/activities/a/shadowing/sentences/s/constraints?revision=7');
  expect(submitPath('l', 'a', 's', 7)).toBe('/api/v1/lessons/l/activities/a/shadowing/sentences/s/attempts?revision=7');
  const upload = vi.fn().mockResolvedValue({ attemptId: 'attempt' });
  await submitShadowing({ upload } as never, '/submit', new File(['audio'], 'sample.webm', { type: 'audio/webm' }), 'key');
  expect(upload).toHaveBeenCalledWith('/submit', expect.any(FormData), { idempotencyKey: 'key', signal: undefined, timeoutMs: 60000 });
  const form = upload.mock.calls[0][1] as FormData;
  expect(form.get('audio')).toBeInstanceOf(File);
});
