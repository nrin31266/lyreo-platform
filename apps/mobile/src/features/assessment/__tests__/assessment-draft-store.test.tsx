import AsyncStorage from '@react-native-async-storage/async-storage';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import {
  buildAssessmentDraftKey,
  clearAssessmentDraft,
  readAssessmentDraft,
  writeAssessmentDraft,
} from '../assessment-draft-store';

const mockStore = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => {
    mockStore.set(key, value);
  }),
  removeItem: jest.fn(async (key: string) => {
    mockStore.delete(key);
  }),
  getAllKeys: jest.fn(async () => [...mockStore.keys()]),
  multiRemove: jest.fn(async (keys: string[]) => {
    for (const key of keys) mockStore.delete(key);
  }),
}));

beforeEach(() => {
  mockStore.clear();
  jest.clearAllMocks();
});

it('writes, reads, clears, and purges only assessment draft keys', async () => {
  const draft = {
    sessionId: 'sess-1',
    answers: { q1: 'B' },
    flaggedIds: ['q1'],
    dirty: true,
    updatedAt: 1_700_000_000_000,
  };

  await writeAssessmentDraft('http://localhost:8080/', 'learner-1', draft);
  const key = buildAssessmentDraftKey('http://localhost:8080', 'learner-1', 'sess-1');
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(key, expect.any(String));

  const restored = await readAssessmentDraft('http://localhost:8080', 'learner-1', 'sess-1');
  expect(restored).toEqual(draft);

  // Other learner scope cannot read it.
  expect(await readAssessmentDraft('http://localhost:8080', 'learner-2', 'sess-1')).toBeNull();

  // Keep unrelated storage untouched when purging.
  mockStore.set('lyreo.other.key', 'keep-me');
  await runRegisteredPurgeHandlers();
  expect([...mockStore.entries()]).toEqual([['lyreo.other.key', 'keep-me']]);

  await writeAssessmentDraft('http://localhost:8080', 'learner-1', draft);
  await clearAssessmentDraft('http://localhost:8080', 'learner-1', 'sess-1');
  expect(await readAssessmentDraft('http://localhost:8080', 'learner-1', 'sess-1')).toBeNull();
});
