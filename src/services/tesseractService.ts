import { createWorker, PSM, type Worker } from 'tesseract.js';
import type {
  OcrLanguage,
  OcrOptions,
  OcrProgress,
  OcrResult,
  TesseractPsm,
} from '../types/contact.ts';

/**
 * Cleans common Tesseract OCR noise produced by business card icons, logos,
 * carousel arrows, and background photos—WITHOUT altering real contact text.
 *
 * The unmodified raw text is always preserved separately in `OcrResult.rawText`.
 */
export function cleanOcrText(rawText: string): string {
  const cleanedLines = rawText
    .split(/\r?\n/)
    .map((line) => cleanSingleOcrLine(line))
    .filter((line) => line.length >= 2);

  return cleanedLines.join('\n');
}

export function cleanSingleOcrLine(rawLine: string): string {
  let line = rawLine
    // Remove invisible zero-width chars
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    // Replace common decorative bullet/icon symbols misread from phone/mail/pin/globe icons
    .replace(/[©®™§¶•·▪▸►◆◇●○■□★☆✓✔✕✖✦✧]/g, ' ')
    // Remove bracket/arrow noise often read from UI arrows (< >) or portrait borders
    .replace(/[[\]{}|<>~`^]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Strip leading "@" ONLY when it is isolated (e.g., phone icon read as "@ 123-456-7890")
  line = line.replace(/^@\s+/, '');

  // Strip leading noise prefixes like "9. " before ALL-CAPS company names or "#80 " before text
  line = line.replace(/^#\d+\s+/, '');
  line = line.replace(/^\d{1,2}\.\s+(?=[A-Z]{2,})/, '');

  // Strip isolated leading punctuation
  line = line.replace(/^[,;:\-–—/\\*!?"'()]+(?:\s+|$)/, '').trim();

  // Strip trailing isolated icon/photo artifacts such as "P ] (" or "k" or "-" or ","
  line = line.replace(/\s+[(\\/]+$/, '');
  line = line.replace(/\s+[-–—,;:]+$/, '');
  // Remove trailing lone uppercase/lowercase garbage token after a full multi-word line
  // (e.g. "JULIANA SILVA k" -> "JULIANA SILVA"), while keeping valid suffixes like "P" in "S. P"
  line = line.replace(/^([A-Za-z][A-Za-z.,'&\s-]{5,})\s+[a-z]$/, '$1');
  // Remove trailing stray capital artifact pair like "LARANA, INC P"
  line = line.replace(/^([A-Z0-9,\s.&]{4,},\s*(?:INC|LTD|LLP|LLC|CORP|PVT))\s+[A-Z]$/i, '$1');

  // Trim stray edge punctuation again after token cleanup
  line = line.replace(/^[,;:\-–—.\s]+|[,;:\-–—\s]+$/g, '').trim();

  // Ignore lines that are just symbols/digits of length <= 2 (logo fragments)
  const alnumCount = line.replace(/[^a-zA-Z0-9]/g, '').length;
  if (alnumCount < 2) return '';

  // Ignore lines with mostly garbage punctuation (e.g. photo edge artifacts)
  if (alnumCount / line.length < 0.45) return '';

  return line;
}

function mapPsm(psm?: TesseractPsm): PSM {
  switch (psm) {
    case '3':
      return PSM.AUTO;
    case '6':
      return PSM.SINGLE_BLOCK;
    case '11':
    default:
      return PSM.SPARSE_TEXT;
  }
}

function mapTesseractStatus(status: string): string {
  switch (status) {
    case 'loading tesseract core':
      return 'Loading Tesseract OCR engine…';
    case 'initializing tesseract':
      return 'Initializing Tesseract…';
    case 'loading language traineddata':
      return 'Loading language model (cached for offline use)…';
    case 'initializing api':
      return 'Preparing text recognizer…';
    case 'recognizing text':
      return 'Reading text with Tesseract.js…';
    default:
      return status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Processing…';
  }
}

/**
 * Enhanced Tesseract.js browser engine.
 * - Uses WebAssembly inside a Web Worker (never uploads images).
 * - Configures page segmentation mode (PSM), 300 DPI hint, and interword spacing.
 * - Preserves raw OCR text and also produces cleaned text free of icon artifacts.
 */
class TesseractEngine {
  readonly id = 'tesseract.js';
  readonly name = 'Tesseract.js (Local Web Worker)';

  private worker: Worker | null = null;
  private loadedLanguage: OcrLanguage | null = null;
  private progressHandler: ((p: OcrProgress) => void) | null = null;

  private async ensureWorker(
    language: OcrLanguage,
    onProgress?: (p: OcrProgress) => void,
  ): Promise<Worker> {
    this.progressHandler = onProgress ?? null;

    if (this.worker && this.loadedLanguage === language) {
      return this.worker;
    }

    await this.dispose();
    this.progressHandler?.({ status: `Loading ${language} OCR model…`, progress: 0.05 });

    const worker = await createWorker(language, 1, {
      logger: (msg) => {
        if (!this.progressHandler) return;
        const clamped =
          typeof msg.progress === 'number' ? Math.max(0, Math.min(1, msg.progress)) : 0;
        this.progressHandler({ status: mapTesseractStatus(msg.status), progress: clamped });
      },
    });

    this.worker = worker;
    this.loadedLanguage = language;
    return worker;
  }

  async recognize(image: Blob | string, options: OcrOptions = {}): Promise<OcrResult> {
    const language: OcrLanguage = options.language ?? 'eng';
    const psm: TesseractPsm = options.psm ?? '11';
    const signal = options.signal;

    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled.', 'AbortError');
    }

    const startTime = performance.now();
    const worker = await this.ensureWorker(language, options.onProgress);

    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled.', 'AbortError');
    }

    let aborted = false;
    const onAbort = () => {
      aborted = true;
      void this.dispose();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    try {
      // Configure Tesseract for mixed business card layouts (text + logo + photo + icons)
      await worker.setParameters({
        tessedit_pageseg_mode: mapPsm(psm),
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });

      const response = await worker.recognize(image);

      if (aborted || signal?.aborted) {
        throw new DOMException('OCR scan cancelled.', 'AbortError');
      }

      const rawText = (response.data.text ?? '').trim();
      const cleanedText = cleanOcrText(rawText);
      const confidence =
        typeof response.data.confidence === 'number' ? Math.round(response.data.confidence) : 0;
      const lines = cleanedText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);

      return {
        rawText,
        text: cleanedText || rawText,
        confidence,
        engine: this.id,
        language,
        durationMs: Math.round(performance.now() - startTime),
        lines,
        note: `PSM ${psm}`,
      };
    } catch (error) {
      if (aborted || signal?.aborted) {
        throw new DOMException('OCR scan cancelled.', 'AbortError');
      }
      await this.dispose();
      throw error instanceof Error
        ? error
        : new Error('Tesseract OCR failed. Please try again with a clearer image.');
    } finally {
      signal?.removeEventListener('abort', onAbort);
      this.progressHandler = null;
    }
  }

  async dispose(): Promise<void> {
    const w = this.worker;
    this.worker = null;
    this.loadedLanguage = null;
    if (w) {
      try {
        await w.terminate();
      } catch {
        // Ignore if worker already terminated
      }
    }
  }
}

export const tesseractEngine = new TesseractEngine();

export async function extractWithTesseract(
  image: Blob | string,
  options?: OcrOptions,
): Promise<OcrResult> {
  return tesseractEngine.recognize(image, options);
}
