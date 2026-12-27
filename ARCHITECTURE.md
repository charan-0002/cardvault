# CardVault — Architecture

## End-to-End Local Workflow

```mermaid
flowchart TD
  A["Open CardVault"] --> B["Select Input"]
  B --> C["Take Photo"]
  B --> D["Upload Image"]
  B --> E["Enter Manually"]
  C --> F["Image Preview (Front / Back)"]
  D --> F
  F --> G["Rotate / Crop / Grayscale / Contrast"]
  G --> H["Canvas API Preprocessing + Quality Check"]
  H --> I["extractText() — Tesseract.js Web Worker"]
  I --> J["Raw OCR Text + Confidence + Time"]
  J --> K["fieldParser.ts (Regex & Heuristics)"]
  K --> L["Editable Review Form"]
  E --> L
  L --> M{"Duplicate Check"}
  M -- "Match found" --> N["Update / Save Separately / Cancel"]
  M -- "No match" --> O["Save to CardVaultDB (IndexedDB)"]
  N --> O
  O --> P["Contact History & Quick Actions"]
  P --> Q["Export VCF / CSV / JSON Backup"]
```

## Folder Structure & File Responsibilities

```text
d:\clip\
├── public/
│   ├── icons/                   # logo.svg + real PNG PWA icons (192, 512, maskable-512)
│   ├── ocr/                     # Notes for optional self-hosted Tesseract model files
│   ├── manifest.webmanifest     # PWA metadata (name, colors, standalone mode, icons)
│   └── sw.js                    # Service Worker (shell cache + OCR model cache)
├── src/
│   ├── components/
│   │   ├── CameraCapture.tsx    # Native camera & gallery file picker
│   │   ├── ImagePreview.tsx     # Rotate, drag-to-crop, grayscale, contrast & quality notice
│   │   ├── ContactForm.tsx      # Editable review form, raw OCR viewer & test logger
│   │   ├── ContactTable.tsx     # Responsive contact cards (mobile) & table (desktop)
│   │   ├── ContactDetail.tsx    # Quick actions (Call, WA, Email, Maps, Website, LinkedIn, VCF)
│   │   ├── DuplicateModal.tsx   # Warning dialog with Update / Save Separately / Cancel
│   │   └── Navigation.tsx       # Mobile bottom navigation bar (Scanner, History, Settings)
│   ├── pages/
│   │   ├── Scanner.tsx          # Orchestrates Capture -> Preview -> OCR -> Review -> Save
│   │   ├── History.tsx          # Search, sort, bulk CSV/VCF export, contact list
│   │   └── Settings.tsx         # OCR language, photo storage, backup/restore, test log, PWA guide
│   ├── services/
│   │   ├── ocrService.ts        # Decoupled OcrEngine adapter (extractText)
│   │   ├── imageProcessing.ts   # Pure Canvas resizing, rotation, crop, grayscale, contrast, QA
│   │   ├── fieldParser.ts       # Regex + keyword classifier for Indian/international cards
│   │   ├── duplicateService.ts  # Phone/email/name+company normalizer & matcher
│   │   ├── databaseService.ts   # CardVaultDB IndexedDB wrapper (3 stores)
│   │   ├── exportService.ts     # vCard 3.0, CSV, JSON backup/restore & safe URL helpers
│   │   └── settingsService.ts   # Lightweight localStorage helper for user preferences
│   ├── types/
│   │   └── contact.ts           # Shared TypeScript interfaces
│   ├── styles/
│   │   └── main.css             # Minimal white & blue mobile-first stylesheet
│   ├── App.tsx                  # Shell, navigation, banners, modals, PWA install prompt
│   └── main.tsx                 # React mount + production Service Worker registration
├── tests/
│   ├── sampleCards.ts           # 12 synthetic Indian business card text samples
│   └── fieldParser.test.ts      # Unit tests (Node built-in test runner)
└── index.html
```

## Decoupled OCR Engine Design

The entire application interacts with OCR through one function:

```ts
const result = await extractText(imageBlob, {
  language: 'eng',
  onProgress: (p) => console.log(p.status, p.progress),
  signal: abortController.signal,
});
```

`src/services/ocrService.ts` defines the `OcrEngine` interface:

```ts
export interface OcrEngine {
  readonly id: string;
  readonly name: string;
  recognize(image: Blob | string, options?: OcrOptions): Promise<OcrResult>;
  dispose(): Promise<void>;
}
```

When you are ready to try **PaddleOCR.js** in Phase 3:
1. Create a class `PaddleOcrEngine implements OcrEngine`.
2. Call `setActiveOcrEngine(new PaddleOcrEngine())`.
3. Zero changes are needed in `Scanner.tsx`, `ContactForm.tsx`, `fieldParser.ts`, `databaseService.ts`, or `exportService.ts`.

## IndexedDB Schema (`CardVaultDB`, v1)

| Object Store | Key Path | Indexes | Purpose |
| --- | --- | --- | --- |
| `contacts` | `id` | `name`, `company`, `email`, `createdAt` | Structured digital contacts |
| `cardImages` | `contactId` | — | Optional compressed JPEG front/back card photos |
| `scanLogs` | `id` | `createdAt` | Optional real-card accuracy observations for testing |
