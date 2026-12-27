import type {
  DualOcrResult,
  OcrEngineMode,
  OcrOptions,
  OcrResult,
} from '../types/contact.ts';
import { paddleOcrEngine } from './paddleOCRService.ts';
import { tesseractEngine } from './tesseractService.ts';

/**
 * Common OCR Engine Interface.
 * Both `tesseractService.ts` and `paddleOCRService.ts` implement this contract
 * so they remain completely independent and easy to compare or swap.
 */
export interface OcrEngine {
  readonly id: string;
  readonly name: string;
  recognize(image: Blob | string, options?: OcrOptions): Promise<OcrResult>;
  dispose(): Promise<void>;
}

let activeMode: OcrEngineMode = 'tesseract';

export function getActiveOcrEngine(): Pick<OcrEngine, 'id' | 'name'> {
  if (activeMode === 'paddle') {
    return { id: paddleOcrEngine.id, name: paddleOcrEngine.name };
  }
  if (activeMode === 'both') {
    return { id: 'tesseract+paddle', name: 'Tesseract.js + PaddleOCR.js (Compare)' };
  }
  return { id: tesseractEngine.id, name: tesseractEngine.name };
}

export function setActiveOcrEngineMode(mode: OcrEngineMode): void {
  activeMode = mode;
}

/**
 * Runs a single OCR engine (`tesseract` or `paddle`).
 * Example: `const result = await extractText(imageBlob, { language: 'eng' }, 'tesseract');`
 */
export async function extractText(
  image: Blob | string,
  options?: OcrOptions,
  engine: 'tesseract' | 'paddle' = activeMode === 'paddle' ? 'paddle' : 'tesseract',
): Promise<OcrResult> {
  if (engine === 'paddle') {
    return paddleOcrEngine.recognize(image, options);
  }
  return tesseractEngine.recognize(image, options);
}

/**
 * Executes Tesseract.js and PaddleOCR.js SEQUENTIALLY (better for mobile RAM)
 * and returns both results so the user can compare accuracy side by side.
 */
export async function runBothEngines(
  image: Blob | string,
  options: OcrOptions = {},
): Promise<DualOcrResult> {
  const out: DualOcrResult = {};

  try {
    out.tesseract = await tesseractEngine.recognize(image, {
      ...options,
      onProgress: (p) =>
        options.onProgress?.({
          status: `[1/2 Tesseract] ${p.status}`,
          progress: p.progress * 0.5,
        }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    out.tesseractError = err instanceof Error ? err.message : 'Tesseract.js failed.';
  }

  if (options.signal?.aborted) {
    throw new DOMException('OCR scan cancelled.', 'AbortError');
  }

  try {
    out.paddle = await paddleOcrEngine.recognize(image, {
      ...options,
      onProgress: (p) =>
        options.onProgress?.({
          status: `[2/2 PaddleOCR] ${p.status}`,
          progress: 0.5 + p.progress * 0.5,
        }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    out.paddleError = err instanceof Error ? err.message : 'PaddleOCR.js failed.';
  }

  return out;
}

/** Releases memory held by any initialized OCR worker/runtime. */
export async function terminateOcrWorker(): Promise<void> {
  await Promise.all([tesseractEngine.dispose(), paddleOcrEngine.dispose()]);
}
