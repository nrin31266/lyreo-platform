import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageManipulatorContext, type ImageRef } from 'expo-image-manipulator';

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export class AvatarPhotoTooLarge extends Error {}

async function renderAvatar(source: string) {
  const loader = ImageManipulator.manipulate(source);
  let image: ImageRef | undefined;
  let cropper: ImageManipulatorContext | undefined;
  let rendered: ImageRef | undefined;
  try {
    // Use the decoded dimensions, which include the native loader's orientation correction.
    image = await loader.renderAsync();
    const side = Math.min(image.width, image.height);
    cropper = ImageManipulator.manipulate(image);
    cropper.crop({
      originX: Math.floor((image.width - side) / 2),
      originY: Math.floor((image.height - side) / 2),
      width: side,
      height: side,
    });
    if (side > 512) cropper.resize({ width: 512 });
    rendered = await cropper.renderAsync();
    return await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 });
  } finally {
    rendered?.release();
    cropper?.release();
    image?.release();
    loader.release();
  }
}

export async function withAvatarJpeg<T>(source: string, upload: (file: File) => Promise<T>): Promise<T> {
  const { uri } = await renderAvatar(source);
  if (!uri.startsWith('file://')) throw new Error('Profile photo file is unavailable');
  const file = new File(uri);
  try {
    if (!file.exists || file.size === 0) throw new Error('Profile photo file is empty');
    if (file.size > MAX_UPLOAD_BYTES) throw new AvatarPhotoTooLarge();
    return await upload(file);
  } finally {
    if (file.exists) {
      try { file.delete(); } catch { /* The temporary file remains in the OS cache. */ }
    }
  }
}
