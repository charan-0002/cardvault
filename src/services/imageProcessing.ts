import type {
  CropRect,
  ImageQualityReport,
  PreprocessOptions,
} from '../types/contact.ts';

/**
 * Target edge size bounds for OCR input.
 * - Low-res screenshots (e.g., 500x300) get automatically upscaled toward MIN_TARGET_DIMENSION.
 * - Huge camera photos (e.g., 4000x3000) get downscaled to DEFAULT_MAX_DIMENSION.
 */
export const DEFAULT_MAX_DIMENSION = 1800;
export const MIN_TARGET_DIMENSION = 1200;

/** Max edge size when storing optional thumbnail/card images in IndexedDB. */
export const STORAGE_MAX_DIMENSION = 1000;

export function validateImageFile(file: File): string | null {
  if (!file) return 'No file selected.';
  const hasImageMime = file.type.startsWith('image/');
  const hasImageExt = /\.(jpe?g|png|webp|bmp|gif|heic|heif)$/i.test(file.name);
  if (!hasImageMime && !hasImageExt) {
    return 'Unsupported file format. Please select a JPEG, PNG, or WebP image.';
  }
  const maxBytes = 25 * 1024 * 1024;
  if (file.size > maxBytes) {
    return 'Image file is too large (over 25 MB). Please choose a smaller photo.';
  }
  return null;
}

/** Reads a File/Blob into a browser-local Data URL (never leaves the device). */
export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read the image file.'));
    reader.readAsDataURL(file);
  });
}

/** Loads a Data URL or Object URL into an HTMLImageElement. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Could not decode this image. If it is HEIC, try converting to JPEG/PNG.'));
    img.src = src;
  });
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function clampCropRect(crop: CropRect): CropRect {
  const x = clamp(crop.x, 0, 0.95);
  const y = clamp(crop.y, 0, 0.95);
  const width = clamp(crop.width, 0.05, 1 - x);
  const height = clamp(crop.height, 0.05, 1 - y);
  return { x, y, width, height };
}

/**
 * Renders a rotated image onto a temporary canvas (no crop/filter yet).
 */
function renderRotatedCanvas(
  img: HTMLImageElement,
  rotation: 0 | 90 | 180 | 270,
): HTMLCanvasElement {
  const swap = rotation === 90 || rotation === 270;
  const targetW = swap ? img.naturalHeight : img.naturalWidth;
  const targetH = swap ? img.naturalWidth : img.naturalHeight;

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available in this browser.');

  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas;
}

/**
 * Lightweight 3x3 edge-preserving denoise (bilateral-inspired weighted average).
 * Reduces JPEG ringing & speckled pastel background noise while keeping text edges sharp.
 */
function applyLightDenoise(imgData: ImageData): void {
  const { width, height, data } = imgData;
  const src = new Uint8ClampedArray(data);
  const threshold = 28; // Only average neighboring pixels with similar intensity

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const centerR = src[idx];
      const centerG = src[idx + 1];
      const centerB = src[idx + 2];

      let sumR = centerR * 2;
      let sumG = centerG * 2;
      let sumB = centerB * 2;
      let weightSum = 2;

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nIdx = ((y + dy) * width + (x + dx)) * 4;
          const diff =
            (Math.abs(src[nIdx] - centerR) +
              Math.abs(src[nIdx + 1] - centerG) +
              Math.abs(src[nIdx + 2] - centerB)) /
            3;
          if (diff <= threshold) {
            sumR += src[nIdx];
            sumG += src[nIdx + 1];
            sumB += src[nIdx + 2];
            weightSum += 1;
          }
        }
      }

      data[idx] = sumR / weightSum;
      data[idx + 1] = sumG / weightSum;
      data[idx + 2] = sumB / weightSum;
    }
  }
}

/**
 * Applies rotation, manual crop, auto-upscaling for small images (or downscaling
 * for huge images), optional grayscale, contrast enhancement, and basic denoising.
 *
 * The original source image is never modified.
 */
export async function preprocessImage(
  sourceDataUrl: string,
  options: PreprocessOptions,
): Promise<{ blob: Blob; dataUrl: string; quality: ImageQualityReport }> {
  const img = await loadImage(sourceDataUrl);
  const rotatedCanvas = renderRotatedCanvas(img, options.rotation);

  const crop = options.crop ? clampCropRect(options.crop) : { x: 0, y: 0, width: 1, height: 1 };
  const sx = Math.round(crop.x * rotatedCanvas.width);
  const sy = Math.round(crop.y * rotatedCanvas.height);
  const sw = Math.max(1, Math.round(crop.width * rotatedCanvas.width));
  const sh = Math.max(1, Math.round(crop.height * rotatedCanvas.height));

  // Determine optimal scale:
  // - Downscale huge photos to maxDim
  // - Upscale small card screenshots up to ~2.5x (never exceeding maxDim)
  const maxDim = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const longestSide = Math.max(sw, sh);
  let scale = 1;
  let wasUpscaled = false;

  if (longestSide > maxDim) {
    scale = maxDim / longestSide;
  } else if (options.autoUpscale !== false && longestSide < MIN_TARGET_DIMENSION) {
    scale = Math.min(2.5, MIN_TARGET_DIMENSION / longestSide, maxDim / longestSide);
    wasUpscaled = scale > 1.05;
  }

  const dw = Math.max(1, Math.round(sw * scale));
  const dh = Math.max(1, Math.round(sh * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = dw;
  outCanvas.height = dh;

  const ctx = outCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context is not available in this browser.');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(rotatedCanvas, sx, sy, sw, sh, 0, 0, dw, dh);

  const imgData = ctx.getImageData(0, 0, dw, dh);
  const data = imgData.data;

  // Apply grayscale + gentle contrast stretch
  const shouldFilter = options.grayscale || Math.abs(options.contrast - 1) > 0.01;
  const contrastFactor = clamp(options.contrast, 0.5, 2.5);

  if (shouldFilter) {
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      if (options.grayscale) {
        // Rec. 709 perceived luminance weights
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = gray;
        g = gray;
        b = gray;
      }

      if (Math.abs(contrastFactor - 1) > 0.01) {
        r = clamp((r - 128) * contrastFactor + 128, 0, 255);
        g = clamp((g - 128) * contrastFactor + 128, 0, 255);
        b = clamp((b - 128) * contrastFactor + 128, 0, 255);
      }

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
  }

  // Apply lightweight edge-preserving noise removal when requested
  if (options.denoise && dw * dh <= 2_600_000) {
    applyLightDenoise(imgData);
  }

  if (shouldFilter || options.denoise) {
    ctx.putImageData(imgData, 0, 0);
  }

  const quality = analyzeImageDataQuality(imgData);
  quality.wasUpscaled = wasUpscaled;

  const dataUrl = outCanvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode processed image.'))),
      'image/png',
    );
  });

  return { blob, dataUrl, quality };
}

/**
 * Generates a lightweight compressed JPEG for optional local storage in IndexedDB.
 */
export async function compressForStorage(
  sourceDataUrl: string,
  maxDimension = STORAGE_MAX_DIMENSION,
  jpegQuality = 0.75,
): Promise<string> {
  const img = await loadImage(sourceDataUrl);
  const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return sourceDataUrl;

  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL('image/jpeg', jpegQuality);
}

/**
 * Evaluates raw ImageData to warn the user about low resolution, darkness, glare, or flat contrast.
 */
export function analyzeImageDataQuality(imgData: ImageData): ImageQualityReport {
  const { width, height, data } = imgData;
  const warnings: string[] = [];

  if (width < 400 || height < 220) {
    warnings.push(
      `Image resolution is low (${width}×${height}px). Auto-upscale helps, or move closer for a sharper photo.`,
    );
  }

  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 20000));

  let sum = 0;
  let sumSq = 0;
  let count = 0;

  for (let p = 0; p < totalPixels; p += step) {
    const i = p * 4;
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += lum;
    sumSq += lum * lum;
    count++;
  }

  const brightness = count > 0 ? sum / count : 0;
  const variance = count > 0 ? Math.max(0, sumSq / count - brightness * brightness) : 0;
  const contrast = Math.sqrt(variance);

  if (brightness < 65) {
    warnings.push('Image looks dark. Turn on better lighting or increase contrast before scanning.');
  } else if (brightness > 235) {
    warnings.push('Image looks very bright or washed out. Avoid glare or direct flash.');
  }

  if (contrast < 28) {
    warnings.push('Text contrast looks low. Try enabling grayscale and higher contrast.');
  }

  return {
    width,
    height,
    brightness: Math.round(brightness),
    contrast: Math.round(contrast),
    isOk: warnings.length === 0,
    warnings,
  };
}

/** Convenience helper to check quality of an unmodified original Data URL. */
export async function checkImageQuality(sourceDataUrl: string): Promise<ImageQualityReport> {
  const img = await loadImage(sourceDataUrl);
  const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      width: img.naturalWidth,
      height: img.naturalHeight,
      brightness: 128,
      contrast: 50,
      isOk: true,
      warnings: [],
    };
  }

  ctx.drawImage(img, 0, 0, w, h);
  const report = analyzeImageDataQuality(ctx.getImageData(0, 0, w, h));
  const trueWarnings = report.warnings.filter((msg) => !msg.startsWith('Image resolution is low'));

  if (img.naturalWidth < 400 || img.naturalHeight < 220) {
    trueWarnings.unshift(
      `Image resolution is low (${img.naturalWidth}×${img.naturalHeight}px). Auto-upscale helps, or move closer for a sharper photo.`,
    );
  }

  return {
    ...report,
    width: img.naturalWidth,
    height: img.naturalHeight,
    isOk: trueWarnings.length === 0,
    warnings: trueWarnings,
  };
}
