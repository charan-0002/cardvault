/**
 * Core data models for CardVault.
 * Keeping every type in one small module makes it easy to share
 * consistent contracts between UI components, parser, OCR engines, LLM, and IndexedDB.
 */

export interface Contact {
  id: string;
  name: string;
  designation: string;
  company: string;
  industry?: string;
  mobile: string;
  officePhone: string;
  email: string;
  website: string;
  linkedin?: string;
  socialLinks?: string;
  address: string;
  pinCode: string;
  notes: string;
  eventTag: string;
  followUpDate?: string;
  /** Supabase private Storage paths (never Base64 strings!). */
  frontImagePath?: string;
  backImagePath?: string;
  rawOcrText?: string;
  ocrEngine?: string;
  createdAt: number;
  updatedAt: number;
}

/** Editable form state before a contact receives an id and timestamps. */
export type ContactDraft = Omit<Contact, 'id' | 'createdAt' | 'updatedAt'>;

/** Separate image record so contact lists remain fast and lightweight. */
export interface CardImageRecord {
  contactId: string;
  frontDataUrl: string;
  backDataUrl?: string;
  updatedAt: number;
}

export type FieldKey =
  | 'name'
  | 'designation'
  | 'company'
  | 'industry'
  | 'mobile'
  | 'officePhone'
  | 'email'
  | 'website'
  | 'socialLinks'
  | 'address'
  | 'pinCode';

export type ConfidenceLevel = 'high' | 'medium' | 'low' | 'empty';

export interface ParsedFields {
  fields: {
    name: string;
    designation: string;
    company: string;
    industry: string;
    mobile: string;
    officePhone: string;
    email: string;
    website: string;
    socialLinks: string;
    address: string;
    pinCode: string;
  };
  /** Helps the Review screen highlight uncertain or auto-guessed values. */
  confidence: Record<FieldKey, ConfidenceLevel>;
  /** Human-readable notes explaining why a field was flagged. */
  warnings: string[];
  /** Lines that did not clearly map to any field (shown as helpful context). */
  unmatchedLines: string[];
  /**
   * Short, filtered lines safe to send to an optional LLM (excludes phones,
   * emails, websites, social links, addresses, and PIN codes to minimize tokens
   * and protect contact privacy).
   */
  llmCandidateLines: string[];
}

export type OcrLanguage =
  | 'eng'
  | 'eng+hin'
  | 'eng+kan'
  | 'eng+tel'
  | 'eng+tam'
  | 'hin'
  | 'kan'
  | 'tel'
  | 'tam';

export type OcrEngineMode = 'tesseract' | 'paddle' | 'both';

/** Selected Tesseract.js Page Segmentation Mode (PSM). */
export type TesseractPsm = '3' | '6' | '11';

export interface OcrProgress {
  status: string;
  /** Value between 0 and 1. */
  progress: number;
}

export interface OcrResult {
  /** Unmodified raw text emitted directly by the OCR engine. */
  rawText: string;
  /** Cleaned text with stray icon/photo artifacts stripped for better parsing. */
  text: string;
  /** Overall mean confidence reported by the OCR engine (0 to 100). */
  confidence: number;
  engine: 'tesseract.js' | 'paddleocr.js' | string;
  language: OcrLanguage;
  durationMs: number;
  lines: string[];
  /** Optional engine-specific warning or runtime metadata. */
  note?: string;
}

export interface DualOcrResult {
  tesseract?: OcrResult;
  tesseractError?: string;
  paddle?: OcrResult;
  paddleError?: string;
}

export interface OcrOptions {
  language?: OcrLanguage;
  psm?: TesseractPsm;
  onProgress?: (progress: OcrProgress) => void;
  signal?: AbortSignal;
}

export interface ImageQualityReport {
  width: number;
  height: number;
  /** Average perceived luminance (0 = pure black, 255 = pure white). */
  brightness: number;
  /** Standard deviation of luminance (lower = flat / low contrast). */
  contrast: number;
  /** True when the original image was automatically upscaled for OCR. */
  wasUpscaled?: boolean;
  isOk: boolean;
  warnings: string[];
}

/** Crop rectangle expressed in normalized coordinates (0..1). */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PreprocessOptions {
  rotation: 0 | 90 | 180 | 270;
  crop: CropRect | null;
  grayscale: boolean;
  /** Contrast multiplier: 1.0 = unchanged, 1.35 = gentle boost. */
  contrast: number;
  /** Automatically upscale small images so OCR sees crisp character edges. */
  autoUpscale?: boolean;
  /** Lightweight 3x3 smoothing to reduce JPEG noise around card text. */
  denoise?: boolean;
  /** Tesseract page segmentation mode. */
  psm?: TesseractPsm;
  /** Maximum width or height after resizing to keep OCR fast & crisp. */
  maxDimension?: number;
}

export type LlmProvider = 'ollama' | 'local-proxy';

export interface LlmSettings {
  /** Kept false by default. The app works completely without AI. */
  enabled: boolean;
  provider: LlmProvider;
  /** Local Ollama URL or user's own local proxy URL (never put secret API keys here!). */
  endpoint: string;
  model: string;
}

export interface LlmClassificationResult {
  name: string | null;
  company: string | null;
  designation: string | null;
  industry: string | null;
}

export interface AppSettings {
  ocrLanguage: OcrLanguage;
  ocrEngine: OcrEngineMode;
  tesseractPsm: TesseractPsm;
  storeCardImages: boolean;
  defaultGrayscale: boolean;
  defaultContrast: number;
  defaultAutoUpscale: boolean;
  defaultDenoise: boolean;
  llm: LlmSettings;
}

export interface DuplicateMatch {
  existing: Contact;
  reasons: Array<'phone' | 'email' | 'name-company'>;
}

/** Optional personal evaluation log for testing real business cards. */
export interface ScanTestLog {
  id: string;
  cardLabel: string;
  engine: string;
  language: OcrLanguage;
  durationMs: number;
  ocrConfidence: number;
  incorrectFields: FieldKey[];
  manualCorrections: number;
  notes: string;
  createdAt: number;
}

export interface BackupPayload {
  app: 'CardVault';
  version: 1;
  exportedAt: string;
  contacts: Contact[];
  images?: CardImageRecord[];
  scanLogs?: ScanTestLog[];
}

export type AppPage = 'scanner' | 'history' | 'my-card' | 'settings';

export interface MyCardProfile {
  fullName: string;
  designation: string;
  company: string;
  mobile: string;
  email: string;
  website: string;
  linkedin: string;
  address: string;
  introMessage: string;
  cardImageDataUrl?: string;
  updatedAt: number;
}
