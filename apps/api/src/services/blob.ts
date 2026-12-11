import { put, del, head } from '@vercel/blob';
import crypto from 'crypto';
import { AppError } from '../middleware/errorHandler';
import { IMAGE_UPLOAD_LIMITS } from '@ruet/shared';

export interface UploadResult {
  url: string;
  rawUrl: string;
  pathname: string;
  contentType: string;
  sizeBytes: number;
}

/**
 * Resolves the public origin for generating `/api/media/file` proxy URLs.
 * Priority: SERVER_URL -> API_URL -> RENDER_EXTERNAL_URL -> incoming requestOrigin -> localhost fallback.
 */
export function resolveServerUrl(requestOrigin?: string): string {
  const candidates = [
    process.env.SERVER_URL,
    process.env.API_URL,
    process.env.RENDER_EXTERNAL_URL,
    requestOrigin,
  ];

  for (const raw of candidates) {
    const trimmed = raw?.trim().replace(/\/+$/, '');
    if (trimmed) {
      return trimmed.replace(/\/api$/, '');
    }
  }

  return 'http://localhost:4000';
}

/**
 * Uploads an image to Vercel Blob store using the configured BLOB_READ_WRITE_TOKEN.
 * Explicitly uses access: 'private' to adhere to the private store security requirements.
 * Never exposes the token to client browsers.
 */
export async function uploadImageToBlob(params: {
  buffer: Buffer;
  contentType: string;
  originalFilename?: string;
  folder?: 'posts' | 'avatars' | 'chat';
  requestOrigin?: string;
}): Promise<UploadResult> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new AppError(
      'Vercel Blob storage is not configured. BLOB_READ_WRITE_TOKEN is missing.',
      503,
      'STORAGE_UNCONFIGURED'
    );
  }

  const { buffer, contentType, folder = 'posts', requestOrigin } = params;

  if (!IMAGE_UPLOAD_LIMITS.SUPPORTED_MIME_TYPES.includes(contentType)) {
    throw new AppError(
      'Unsupported image format. Allowed formats: JPEG, PNG, WebP.',
      400,
      'UNSUPPORTED_MEDIA_TYPE'
    );
  }

  if (buffer.length > IMAGE_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES) {
    throw new AppError(
      `File size exceeds ${IMAGE_UPLOAD_LIMITS.MAX_FILE_SIZE_BYTES / (1024 * 1024)}MB maximum limit.`,
      400,
      'FILE_TOO_LARGE'
    );
  }

  // Map MIME to extension
  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const ext = extMap[contentType] || 'jpg';
  const pathname = `ruet-common-room/${folder}/${crypto.randomUUID()}.${ext}`;

  try {
    const blob = await put(pathname, buffer, {
      access: 'private', // Strictly required for private store ruet-common-room-media
      contentType,
      token,
      addRandomSuffix: false,
    });

    const serverUrl = resolveServerUrl(requestOrigin);
    const proxyUrl = `${serverUrl}/api/media/file?pathname=${encodeURIComponent(blob.pathname)}`;

    return {
      url: proxyUrl,
      rawUrl: blob.url,
      pathname: blob.pathname,
      contentType,
      sizeBytes: buffer.length,
    };
  } catch (err: any) {
    console.error('[Vercel Blob Upload Error]:', err.message || err);
    throw new AppError(
      'Failed to upload image to private media storage: ' + (err.message || 'Storage error'),
      502,
      'STORAGE_UPLOAD_FAILED'
    );
  }
}

/**
 * Retrieves a private blob from Vercel storage using server-side token authentication.
 * Used by the media proxy endpoint to stream images to clients safely.
 */
export async function getPrivateBlobData(pathname: string): Promise<{ buffer: Buffer; contentType: string }> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    throw new AppError('Storage token unconfigured.', 503, 'STORAGE_UNCONFIGURED');
  }

  try {
    const metadata = await head(pathname, { token });
    if (!metadata || !metadata.url) {
      throw new AppError('Image not found in private media storage.', 404, 'NOT_FOUND');
    }

    const response = await fetch(metadata.url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      throw new AppError('Could not retrieve image from private storage.', response.status, 'FETCH_FAILED');
    }

    const arrayBuf = await response.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuf),
      contentType: metadata.contentType || 'image/jpeg',
    };
  } catch (err: any) {
    if (err instanceof AppError) throw err;
    throw new AppError('Failed to fetch private media file.', 500, 'STORAGE_FETCH_ERROR');
  }
}

/**
 * Deletes an image from Vercel Blob store
 */
export async function deleteImageFromBlob(pathname: string): Promise<void> {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) return;

  try {
    await del(pathname, { token });
  } catch (err: any) {
    console.warn(`[Vercel Blob] Could not delete image ${pathname}:`, err.message || err);
  }
}
