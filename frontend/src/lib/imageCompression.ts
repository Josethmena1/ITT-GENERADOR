const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGES_COUNT = 15;

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return `El archivo "${file.name}" no es válido. Usa solo JPG, PNG o WEBP.`;
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES * 4) {
    return `La imagen "${file.name}" es demasiado pesada para procesarse.`;
  }
  return null;
}

export async function compressImageInBrowser(
  file: File,
  maxDimension = 1600,
  quality = 0.82
): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file;
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const targetMime = file.type === 'image/png' ? 'image/jpeg' : file.type;
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, targetMime, quality)
  );

  if (!blob) return file;

  if (blob.size > MAX_IMAGE_SIZE_BYTES) {
    const smallerBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.65)
    );
    if (smallerBlob) {
      return new File([smallerBlob], file.name.replace(/\.\w+$/, '.jpg'), {
        type: 'image/jpeg',
      });
    }
  }

  const ext = targetMime === 'image/webp' ? '.webp' : '.jpg';
  return new File([blob], file.name.replace(/\.\w+$/, ext), {
    type: targetMime,
  });
}
