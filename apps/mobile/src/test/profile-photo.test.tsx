import { File } from 'expo-file-system';
import { ImageManipulator } from 'expo-image-manipulator';
import { AvatarPhotoTooLarge, withAvatarJpeg } from '@/features/account/avatar-photo';

jest.mock('expo-file-system', () => ({ File: jest.fn() }));
jest.mock('expo-image-manipulator', () => ({
  ImageManipulator: { manipulate: jest.fn() }, SaveFormat: { JPEG: 'jpeg' },
}));

function prepare(width: number, height: number, size: number) {
  const image = { width, height, release: jest.fn() };
  const loader = { renderAsync: jest.fn().mockResolvedValue(image), release: jest.fn() };
  const result = { saveAsync: jest.fn().mockResolvedValue({ uri: 'file:///avatar.jpg' }), release: jest.fn() };
  const cropper = { crop: jest.fn(), resize: jest.fn(), renderAsync: jest.fn().mockResolvedValue(result), release: jest.fn() };
  (ImageManipulator.manipulate as jest.Mock).mockReturnValueOnce(loader).mockReturnValueOnce(cropper);
  const file = { size, exists: true, delete: jest.fn() };
  (File as unknown as jest.Mock).mockImplementationOnce(() => file);
  return { file, image, loader, result, cropper };
}

it('uses the native-decoded portrait dimensions, crops centrally and releases the temporary JPEG', async () => {
  const { file, image, loader, result, cropper } = prepare(1200, 1600, 1024);
  const upload = jest.fn().mockResolvedValue('saved');
  await expect(withAvatarJpeg('content://portrait', upload)).resolves.toBe('saved');
  expect(ImageManipulator.manipulate).toHaveBeenCalledWith(image);
  expect(cropper.crop).toHaveBeenCalledWith({ originX: 0, originY: 200, width: 1200, height: 1200 });
  expect(cropper.resize).toHaveBeenCalledWith({ width: 512 });
  expect(result.saveAsync).toHaveBeenCalledWith({ format: 'jpeg', compress: 0.85 });
  expect(upload).toHaveBeenCalledWith(file);
  for (const resource of [image, loader, result, cropper]) expect(resource.release).toHaveBeenCalledTimes(1);
  expect(file.delete).toHaveBeenCalledTimes(1);
});

it('never upscales small photos or uploads oversized output; cleans up on failed uploads', async () => {
  const upload = jest.fn().mockRejectedValue(new Error('offline'));
  const large = prepare(601, 300, 2 * 1024 * 1024 + 1);
  await expect(withAvatarJpeg('file:///wide.png', upload)).rejects.toBeInstanceOf(AvatarPhotoTooLarge);
  expect(large.cropper.resize).not.toHaveBeenCalled();
  expect(large.cropper.crop).toHaveBeenCalledWith({ originX: 150, originY: 0, width: 300, height: 300 });
  expect(upload).not.toHaveBeenCalled();
  expect(large.file.delete).toHaveBeenCalledTimes(1);
  const small = prepare(128, 128, 100);
  await expect(withAvatarJpeg('file:///small.png', upload)).rejects.toThrow('offline');
  expect(small.file.delete).toHaveBeenCalledTimes(1);
});
