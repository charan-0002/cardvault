import type {
  AppSettings,
  LlmProvider,
  OcrEngineMode,
  OcrLanguage,
  TesseractPsm,
} from '../types/contact.ts';

const SETTINGS_KEY = 'cardvault.settings.v1';

export const DEFAULT_OLLAMA_ENDPOINT = 'http://localhost:11434/api/generate';
export const DEFAULT_OLLAMA_MODEL = 'llama3.2:3b';
export const DEFAULT_PROXY_ENDPOINT = 'http://localhost:3001/api/classify';
export const DEFAULT_PROXY_MODEL = 'openai/gpt-oss-20b';

export const DEFAULT_SETTINGS: AppSettings = {
  ocrLanguage: 'eng',
  ocrEngine: 'tesseract',
  tesseractPsm: '11',
  storeCardImages: false,
  defaultGrayscale: true,
  defaultContrast: 1.35,
  defaultAutoUpscale: true,
  defaultDenoise: true,
  llm: {
    enabled: false,
    provider: 'ollama',
    endpoint: DEFAULT_OLLAMA_ENDPOINT,
    model: DEFAULT_OLLAMA_MODEL,
  },
};

export const OCR_LANGUAGE_OPTIONS: Array<{ value: OcrLanguage; label: string; note: string }> = [
  { value: 'eng', label: 'English', note: 'Fastest & best default accuracy' },
  { value: 'eng+hin', label: 'English + Hindi', note: 'Bilingual cards (Devanagari)' },
  { value: 'eng+kan', label: 'English + Kannada', note: 'Bilingual cards (Kannada)' },
  { value: 'eng+tel', label: 'English + Telugu', note: 'Bilingual cards (Telugu)' },
  { value: 'eng+tam', label: 'English + Tamil', note: 'Bilingual cards (Tamil)' },
  { value: 'hin', label: 'Hindi only', note: 'Devanagari script only' },
  { value: 'kan', label: 'Kannada only', note: 'Kannada script only' },
  { value: 'tel', label: 'Telugu only', note: 'Telugu script only' },
  { value: 'tam', label: 'Tamil only', note: 'Tamil script only' },
];

const VALID_ENGINES = new Set<OcrEngineMode>(['tesseract', 'paddle', 'both']);
const VALID_PSMS = new Set<TesseractPsm>(['3', '6', '11']);
const VALID_PROVIDERS = new Set<LlmProvider>(['ollama', 'local-proxy']);

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, llm: { ...DEFAULT_SETTINGS.llm } };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawLlm = (parsed.llm ?? {}) as Partial<AppSettings['llm']>;

    return {
      ocrLanguage:
        typeof parsed.ocrLanguage === 'string' &&
        OCR_LANGUAGE_OPTIONS.some((o) => o.value === parsed.ocrLanguage)
          ? parsed.ocrLanguage
          : DEFAULT_SETTINGS.ocrLanguage,
      ocrEngine:
        typeof parsed.ocrEngine === 'string' && VALID_ENGINES.has(parsed.ocrEngine as OcrEngineMode)
          ? (parsed.ocrEngine as OcrEngineMode)
          : DEFAULT_SETTINGS.ocrEngine,
      tesseractPsm:
        typeof parsed.tesseractPsm === 'string' && VALID_PSMS.has(parsed.tesseractPsm as TesseractPsm)
          ? (parsed.tesseractPsm as TesseractPsm)
          : DEFAULT_SETTINGS.tesseractPsm,
      storeCardImages:
        typeof parsed.storeCardImages === 'boolean'
          ? parsed.storeCardImages
          : DEFAULT_SETTINGS.storeCardImages,
      defaultGrayscale:
        typeof parsed.defaultGrayscale === 'boolean'
          ? parsed.defaultGrayscale
          : DEFAULT_SETTINGS.defaultGrayscale,
      defaultContrast:
        typeof parsed.defaultContrast === 'number' &&
        parsed.defaultContrast >= 0.8 &&
        parsed.defaultContrast <= 2.2
          ? parsed.defaultContrast
          : DEFAULT_SETTINGS.defaultContrast,
      defaultAutoUpscale:
        typeof parsed.defaultAutoUpscale === 'boolean'
          ? parsed.defaultAutoUpscale
          : DEFAULT_SETTINGS.defaultAutoUpscale,
      defaultDenoise:
        typeof parsed.defaultDenoise === 'boolean'
          ? parsed.defaultDenoise
          : DEFAULT_SETTINGS.defaultDenoise,
      llm: {
        enabled: typeof rawLlm.enabled === 'boolean' ? rawLlm.enabled : false,
        provider:
          typeof rawLlm.provider === 'string' && VALID_PROVIDERS.has(rawLlm.provider as LlmProvider)
            ? (rawLlm.provider as LlmProvider)
            : 'ollama',
        endpoint:
          typeof rawLlm.endpoint === 'string' && rawLlm.endpoint.trim()
            ? rawLlm.endpoint.trim()
            : DEFAULT_OLLAMA_ENDPOINT,
        model:
          typeof rawLlm.model === 'string' && rawLlm.model.trim()
            ? rawLlm.model.trim()
            : DEFAULT_OLLAMA_MODEL,
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, llm: { ...DEFAULT_SETTINGS.llm } };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors for lightweight preference flags.
  }
}
