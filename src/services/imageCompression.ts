/**
 * Browser-side image compression for permanent Supabase Storage uploads.
 *
 * IMPORTANT:
 * - Never run this BEFORE OCR! OCR always runs on the high-quality image.
 * - After OCR completes, we compress a separate copy to WebP (targeting ~100–300 KB)
 *   while keeping small text and phone numbers crisp and readable.
 * - Falls back to JPEG if a browser cannot encode WebP.
 */

export interface CompressedUploadImage {
  blob: Blob;
  contentType: 'image/webp' | 'image/jpeg';
  extension: 'webp' | 'jpg';
  width: number;
  height: number;
  sizeBytes: number;
}

const MAX_UPLOAD_EDGE = 1400;
const TARGET_MAX_BYTES = 300 * 1024; // ~300 KB target ceiling
const QUALITY_STEPS = [0.82, 0.72, 0.62, 0.52];

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode visiting card image for compression.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

/**
 * Compresses a Data URL into a readable ~100–300 KB WebP (or JPEG fallback) Blob.
 */
export async function compressCardImageForUpload(
  sourceDataUrl: string,
  maxEdge = MAX_UPLOAD_EDGE,
): Promise<CompressedUploadImage> {
  const img = await loadHtmlImage(sourceDataUrl);
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  // Test WebP encoding support first
  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let extension: 'webp' | 'jpg' = 'webp';

  let bestBlob = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[0]);
  if (!bestBlob || bestBlob.type !== 'image/webp') {
    mimeType = 'image/jpeg';
    extension = 'jpg';
    bestBlob = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[0]);
  }

  if (!bestBlob) {
    throw new Error('Failed to compress visiting card image.');
  }

  // Step quality down gently only if the image is still larger than ~300 KB
  if (bestBlob.size > TARGET_MAX_BYTES) {
    for (let i = 1; i < QUALITY_STEPS.length; i++) {
      const candidate = await canvasToBlob(canvas, mimeType, QUALITY_STEPS[i]);
      if (!candidate) break;
      bestBlob = candidate;
      if (bestBlob.size <= TARGET_MAX_BYTES) break;
    }
  }

  return {
    blob: bestBlob,
    contentType: mimeType,
    extension,
    width,
    height,
    sizeBytes: bestBlob.size,
  };
}
