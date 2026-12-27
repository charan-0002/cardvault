import type { OcrLanguage, OcrOptions, OcrResult } from '../types/contact.ts';
import { cleanOcrText } from './tesseractService.ts';

/**
 * Lazy-loaded PaddleOCR.js browser engine (`@paddleocr/paddleocr-js`).
 *
 * - Runs directly inside the browser using ONNX Runtime Web (WebAssembly).
 * - Uses lightweight PP-OCRv6_tiny detection & recognition models.
 * - Loaded dynamically ONLY when the user selects PaddleOCR.js or Run Both,
 *   so initial page load stays fast and light.
 * - Never sends business card images to any server.
 */

type PaddleInstance = {
  predict(
    input: Blob | HTMLImageElement | HTMLCanvasElement,
    params?: Record<string, unknown>,
  ): Promise<
    Array<{
      items: Array<{ text: string; score: number }>;
      metrics: { detMs: number; recMs: number; totalMs: number };
      runtime?: { detProvider?: string; recProvider?: string };
    }>
  >;
  dispose(): Promise<void>;
};

class PaddleOcrEngine {
  readonly id = 'paddleocr.js';
  readonly name = 'PaddleOCR.js (Lightweight WASM)';

  private instance: PaddleInstance | null = null;
  private initPromise: Promise<PaddleInstance> | null = null;

  private async ensureInitialized(
    onProgress?: OcrOptions['onProgress'],
    signal?: AbortSignal,
  ): Promise<PaddleInstance> {
    if (this.instance) return this.instance;
    if (this.initPromise) return this.initPromise;

    onProgress?.({
      status: 'Loading PaddleOCR.js SDK & lightweight models (first run downloads once)…',
      progress: 0.15,
    });

    this.initPromise = (async () => {
      // Dynamic import ensures @paddleocr/paddleocr-js is only loaded on demand!
      const { PaddleOCR } = await import('@paddleocr/paddleocr-js');

      if (signal?.aborted) {
        throw new DOMException('OCR scan cancelled.', 'AbortError');
      }

      onProgress?.({
        status: 'Initializing PP-OCRv6_tiny WebAssembly models…',
        progress: 0.45,
      });

      const ocr = (await PaddleOCR.create({
        textDetectionModelName: 'PP-OCRv6_tiny_det',
        textRecognitionModelName: 'PP-OCRv6_tiny_rec',
        ortOptions: {
          backend: 'wasm',
        },
        textDetLimitSideLen: 960,
        textRecScoreThresh: 0.45,
      })) as unknown as PaddleInstance;

      this.instance = ocr;
      return ocr;
    })().catch((err) => {
      this.initPromise = null;
      const msg = err instanceof Error ? err.message : String(err);
      if (/dynamically imported module|ChunkLoadError|Failed to load module script/i.test(msg)) {
        throw new Error(
          'A newer version of CardVault was just deployed. Please refresh this page once and try PaddleOCR.js again.',
        );
      }
      throw new Error(
        `Could not initialize PaddleOCR.js (${msg}). Make sure you are online for the first model download, or switch to Tesseract.js.`,
      );
    });

    return this.initPromise;
  }

  private async toBlob(image: Blob | string): Promise<Blob> {
    if (image instanceof Blob) return image;
    const response = await fetch(image);
    return response.blob();
  }

  async recognize(image: Blob | string, options: OcrOptions = {}): Promise<OcrResult> {
    const language: OcrLanguage = options.language ?? 'eng';
    const signal = options.signal;

    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled.', 'AbortError');
    }

    const startTime = performance.now();
    const ocr = await this.ensureInitialized(options.onProgress, signal);

    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled.', 'AbortError');
    }

    options.onProgress?.({
      status: 'Detecting & reading text with PaddleOCR.js…',
      progress: 0.72,
    });

    const blob = await this.toBlob(image);
    const [result] = await ocr.predict(blob, {
      textDetLimitSideLen: 960,
      textRecScoreThresh: 0.45,
    });

    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled.', 'AbortError');
    }

    const items = result?.items ?? [];
    const rawLines = items.map((item) => item.text.trim()).filter(Boolean);
    const rawText = rawLines.join('\n');
    const cleanedText = cleanOcrText(rawText);

    const meanScore =
      items.length > 0
        ? Math.round((items.reduce((sum, item) => sum + (item.score ?? 0), 0) / items.length) * 100)
        : 0;

    options.onProgress?.({ status: 'PaddleOCR complete.', progress: 1 });

    return {
      rawText,
      text: cleanedText || rawText,
      confidence: meanScore,
      engine: this.id,
      language,
      durationMs: Math.round(performance.now() - startTime),
      lines: cleanedText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
      note: result?.metrics
        ? `PP-OCRv6_tiny (det ${Math.round(result.metrics.detMs)}ms, rec ${Math.round(result.metrics.recMs)}ms)`
        : 'PP-OCRv6_tiny WASM',
    };
  }

  async dispose(): Promise<void> {
    const inst = this.instance;
    this.instance = null;
    this.initPromise = null;
    if (inst) {
      try {
        await inst.dispose();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export const paddleOcrEngine = new PaddleOcrEngine();

export async function extractWithPaddleOCR(
  image: Blob | string,
  options?: OcrOptions,
): Promise<OcrResult> {
  return paddleOcrEngine.recognize(image, options);
}
