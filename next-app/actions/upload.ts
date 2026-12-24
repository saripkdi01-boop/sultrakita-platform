'use server';

import { requireServerUser } from '@/lib/supabase/server';
import { createR2PresignedUpload } from '@/lib/r2';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export async function createR2Upload({ fileName, contentType, size }: { fileName: string; contentType: string; size: number }) {
  await requireServerUser();
  const isVideo = contentType.startsWith('video/');
  if ((!contentType.startsWith('image/') && !isVideo) || contentType.startsWith('image/svg')) {
    throw new Error('Hanya file gambar atau video yang diizinkan.');
  }
  const maxBytes = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (!Number.isInteger(size) || size < 1 || size > maxBytes) {
    throw new Error(`Ukuran file maksimal ${isVideo ? '50 MB' : '20 MB'}.`);
  }
  return createR2PresignedUpload({
    prefix: 'beranda',
    fileName,
    contentType,
    size,
    maxBytes,
    allowedTypes: [],
    needsPublicUrl: true,
  });
}
