import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApiClient } from '@/api/client';
import { uploadLearnerAvatar } from '@/features/account/api';

test('uploads a JPEG file part rather than a React Native URI descriptor', async () => {
  const file = new File(['jpeg bytes'], 'avatar.jpg', { type: 'image/jpeg' });
  const client = {
    requestMultipart: async (path, form, options) => {
      assert.equal(path, '/api/v1/learner/profile/avatar');
      assert.deepEqual(options, { method: 'PUT' });
      const payload = form().get('file');
      assert.ok(payload instanceof File);
      assert.equal(payload.type, 'image/jpeg');
      assert.equal(payload.name, 'avatar.jpg');
    },
  } as ApiClient;

  await uploadLearnerAvatar(client, file);
});
