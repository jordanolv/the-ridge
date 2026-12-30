import { photoUploadSize } from '../../../src/features/member-photos/photo-upload-size';

const JPEG_QUALITY = 0.92;

function encodeJpeg(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => canvas.toBlob(blob => resolve(blob && blob.size > 0 ? blob : null), 'image/jpeg', JPEG_QUALITY));
}

export async function normalizePhotoForUpload(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!bitmap) return file;
  try {
    const { width, height } = photoUploadSize(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, width, height);
    return (await encodeJpeg(canvas)) ?? file;
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
