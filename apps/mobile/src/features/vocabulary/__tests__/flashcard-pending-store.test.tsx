import AsyncStorage from '@react-native-async-storage/async-storage';
import { runRegisteredPurgeHandlers } from '@/api/purge-registry';
import { getFlashcardCoordinator, validPendingReview } from '../flashcard-pending-store';
import type { FlashcardItem, FlashcardReview } from '../flashcard-types';
import type { PendingReview } from '../flashcard-review-coordinator';
import { entryId, unitId, packId } from './study-fixtures';

const mockValues = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
 getItem: jest.fn(async (key: string) => mockValues.get(key) ?? null),
 setItem: jest.fn(async (key: string, value: string) => { mockValues.set(key, value); }),
 removeItem: jest.fn(async (key: string) => { mockValues.delete(key); }),
 getAllKeys: jest.fn(async () => [...mockValues.keys()]),
 multiRemove: jest.fn(async (keys: string[]) => { keys.forEach(key => mockValues.delete(key)); }),
}));
jest.mock('@/api/client', () => ({ generateIdempotencyKey: () => '40000000-0000-4000-8000-000000000004' }));
const item = { entryId, unitId, reviewCount: 0 } as FlashcardItem;
const receipt = { entryId, unitId, packId, reviewCount: 1 } as FlashcardReview;
beforeEach(async () => { await runRegisteredPurgeHandlers(); mockValues.clear(); jest.clearAllMocks(); });
it('namespaces by normalized backend and learner, stores identity only, and purges its own keys on logout', async () => {
 const c = getFlashcardCoordinator('learner-a', 'http://10.0.2.2:8080/');
 expect(getFlashcardCoordinator('learner-a', 'http://10.0.2.2:8080')).toBe(c);
 await expect(c.submit(item, packId, 'GOOD', async () => { throw new Error('offline'); })).rejects.toThrow();
 const raw = [...mockValues.values()][0]; expect(raw).not.toMatch(/token|authorization|password|meaning|content/i);
 expect((await c.restore())?.rating).toBe('GOOD');
 expect(await getFlashcardCoordinator('learner-b', 'http://10.0.2.2:8080').restore()).toBeNull();
 expect(await getFlashcardCoordinator('learner-a', 'https://other.example').restore()).toBeNull();
 mockValues.set('other-feature', 'retain'); await runRegisteredPurgeHandlers();
 expect([...mockValues.entries()]).toEqual([['other-feature', 'retain']]);
});
it('logout during request prevents a late response from restoring purged state', async () => {
 const c = getFlashcardCoordinator('learner', 'http://local'); let finish!: (value: FlashcardReview) => void;
 const pending = c.submit(item, packId, 'HARD', () => new Promise(resolve => { finish = resolve; }));
 await new Promise(resolve => setTimeout(resolve, 0)); await runRegisteredPurgeHandlers(); finish(receipt);
 await expect(pending).rejects.toThrow(); expect(mockValues.size).toBe(0);
 expect(await getFlashcardCoordinator('learner', 'http://local').restore()).toBeNull();
});
it('corrupt or mismatched data fails closed instead of generating a new review key', async () => {
 const c = getFlashcardCoordinator('learner', 'http://local');
 await expect(c.submit(item, packId, 'GOOD', async () => { throw new Error(); })).rejects.toThrow();
 const key = [...mockValues.keys()][0]; mockValues.set(key, '{broken');
 await expect(c.restore()).rejects.toThrow('Unreadable');
 const send = jest.fn(); await expect(c.submit(item, packId, 'GOOD', send)).rejects.toThrow(); expect(send).not.toHaveBeenCalled();
 expect(validPendingReview({ version: 1, learnerId: 'different', backend: 'http://local' } as PendingReview, 'learner', 'http://local')).toBe(false);
 expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
});
