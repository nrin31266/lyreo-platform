import { createExpoAudioCacheDriver } from '../media/audio-cache';
const mockCancel = jest.fn().mockResolvedValue(undefined);
const mockDelete = jest.fn();
const mockDownload = jest.fn();
const mockResumable = jest.fn(() => ({ downloadAsync: mockDownload, cancelAsync: mockCancel }));
const mockLegacyDownload = jest.fn().mockResolvedValue({ status: 200, headers: {}, mimeType: 'audio/mpeg' });
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  Directory: class { uri = 'file:///cache/audio'; },
  File: class { uri = 'file:///cache/audio/recording.part'; exists = true; delete = mockDelete; },
}));
jest.mock('expo-file-system/legacy', () => ({ createDownloadResumable: mockResumable, downloadAsync: mockLegacyDownload }));
afterEach(() => { jest.useRealTimers(); jest.clearAllMocks(); });
it('cancels a timed out native pronunciation download and removes a late partial file', async () => {
  jest.useFakeTimers();
  let complete!: (value: unknown) => void;
  mockDownload.mockReturnValue(new Promise(resolve => { complete = resolve; }));
  const downloading = createExpoAudioCacheDriver().downloadToFile('http://localhost:8080/audio', 'recording.part', {}, 100);
  const rejected = expect(downloading).rejects.toThrow('timed out');
  jest.advanceTimersByTime(101);
  await rejected;
  expect(mockCancel).toHaveBeenCalledTimes(1);
  complete({ status: 200, headers: {}, mimeType: 'audio/mpeg' });
  await Promise.resolve(); await Promise.resolve();
  expect(mockDelete).toHaveBeenCalledTimes(1);
});
it('retains the original native download path when callers do not opt into a timeout', async () => {
  await createExpoAudioCacheDriver().downloadToFile('http://localhost:8080/audio', 'recording.part', {});
  expect(mockLegacyDownload).toHaveBeenCalledTimes(1);
  expect(mockResumable).not.toHaveBeenCalled();
});
