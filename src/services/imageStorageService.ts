import { compressCardImageForUpload } from './imageCompression.ts';
import { requireSupabase } from './supabaseClient.ts';

/**
 * Private Supabase Storage helper for visiting card images.
 *
 * Bucket: "visiting-cards" (PRIVATE — never public!)
 * Folder structure:
 *   visiting-cards/<user_uuid>/<contact_uuid>/front.webp
 *   visiting-cards/<user_uuid>/<contact_uuid>/back.webp
 *
 * Access is protected by Storage RLS policies matching auth.uid().
 */

export const VISITING_CARDS_BUCKET = 'visiting-cards';

export function buildCardImagePath(
  userId: string,
  contactId: string,
  side: 'front' | 'back',
  extension: 'webp' | 'jpg',
  uniqueSuffix?: string,
): string {
  const filename = uniqueSuffix ? `${side}-${uniqueSuffix}.${extension}` : `${side}.${extension}`;
  return `${userId}/${contactId}/${filename}`;
}

/**
 * Compresses a visiting card Data URL to WebP (~100–300 KB) and uploads it
 * to the authenticated user's private folder inside `visiting-cards`.
 * Returns the storage path to store in PostgreSQL.
 */
export async function uploadCardImage(
  userId: string,
  contactId: string,
  side: 'front' | 'back',
  sourceDataUrl: string,
  uniqueSuffix?: string,
): Promise<string> {
  const client = requireSupabase();
  const compressed = await compressCardImageForUpload(sourceDataUrl);
  const path = buildCardImagePath(userId, contactId, side, compressed.extension, uniqueSuffix);

  const { error } = await client.storage.from(VISITING_CARDS_BUCKET).upload(path, compressed.blob, {
    contentType: compressed.contentType,
    upsert: true,
    cacheControl: '3600',
  });

  if (error) {
    throw new Error(`Failed to upload ${side} card image: ${error.message}`);
  }
  return path;
}

/**
 * Generates a temporary signed URL for viewing a private card image.
 * Default lifetime: 1 hour (3600 seconds).
 */
export async function getSignedImageUrl(
  storagePath: string,
  expiresInSeconds = 3600,
): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.storage
    .from(VISITING_CARDS_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Could not load private card image.');
  }
  return data.signedUrl;
}

/**
 * Removes one or more image paths from `visiting-cards`.
 * Used for orphan rollback, replacing old images, and contact deletion.
 */
export async function deleteCardImages(paths: Array<string | null | undefined>): Promise<void> {
  const validPaths = paths.filter((p): p is string => Boolean(p && p.trim()));
  if (validPaths.length === 0) return;

  const client = requireSupabase();
  const { error } = await client.storage.from(VISITING_CARDS_BUCKET).remove(validPaths);
  if (error) {
    throw new Error(`Failed to remove card image(s): ${error.message}`);
  }
}
