# CardVault — Development Log

## Initial Workspace Inspection & Gap Analysis (2026-12-26)

- Inspected `d:\clip` — directory was completely empty (greenfield project).
- Verified environment: Node `v22.20.0`, npm `10.9.3`.
- Gap analysis prior to coding: all 16 requested steps needed to be created cleanly from scratch with minimal dependencies and zero backend/paid services.

## Completed Steps

1. **Project Setup:** Created `package.json` (`react`, `react-dom`, `tesseract.js` + Vite/TypeScript dev deps), `vite.config.ts`, `tsconfig.json`, `tsconfig.node.json`, `index.html`, `.gitignore`, and `src/vite-env.d.ts`. Ran `npm install` (82 packages, 0 vulnerabilities).
2. **Core Types & Services:**
   - `src/types/contact.ts`
   - `src/services/settingsService.ts`
   - `src/services/imageProcessing.ts` (resize, rotate, crop, grayscale, contrast, quality report, JPEG storage compression)
   - `src/services/ocrService.ts` (decoupled `OcrEngine` adapter + `tesseract.js` Web Worker + cancel/progress)
   - `src/services/fieldParser.ts` (regex + heuristic extraction for Indian/international cards)
   - `src/services/duplicateService.ts` (normalized phone, email, name+company checks)
   - `src/services/databaseService.ts` (`CardVaultDB` IndexedDB with `contacts`, `cardImages`, `scanLogs`)
   - `src/services/exportService.ts` (vCard 3.0, CSV, JSON backup/restore, URL validators)
3. **UI Components & Screens:**
   - `src/styles/main.css` (minimal mobile-first white & blue design system)
   - `src/components/Navigation.tsx`, `CameraCapture.tsx`, `ImagePreview.tsx`, `ContactForm.tsx`, `ContactTable.tsx`, `ContactDetail.tsx`, `DuplicateModal.tsx`
   - `src/pages/Scanner.tsx`, `History.tsx`, `Settings.tsx`
   - `src/App.tsx`, `src/main.tsx`
4. **PWA & Offline Support:**
   - `public/icons/logo.svg`, `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`
   - `public/manifest.webmanifest`
   - `public/sw.js` (app shell + Tesseract.js OCR model cache)
   - `public/ocr/README.md`
5. **Automated Unit Tests (`npm test`):**
   - Created 12 synthetic Indian business card samples in `tests/sampleCards.ts`.
   - First test run caught 2 genuine bugs in `fieldParser.ts`:
     1. `"Senior Software Engineer"` matched `company` because `'software'` was checked before job titles. Fixed by checking strong legal company suffixes first, then designations, then softer company keywords.
     2. Bare domain `"novagrid.io"` was skipped because it matched the email domain. Fixed by removing email tokens first so any domain left on a line is treated as a real standalone website.
   - Re-ran `npm test`: **15 / 15 passed** in ~195 ms.
6. **Build Verification:** Added `src/vite-env.d.ts` to fix `import.meta.env.PROD` typing, then verified `tsc --noEmit && vite build`.

## Real-World Testing Status (Pending User Device Testing)

- No real physical business card accuracy numbers are claimed or fabricated.
- Next action: user tests 10–20 real cards on phone/laptop using **Settings → OCR Accuracy Test Log**.

## Iteration 2 — Enhanced Tesseract.js, PaddleOCR.js, Smarter Parser & Selective LLM (2026-12-26)

### Problem Reported by User
Testing the `LARANA, INC / REAL ESTATE / JULIANA SILVA` card with basic Tesseract.js produced noisy symbols (`9.`, `P >] (`, `#80 eal esTare`, `k`, `@`, `©`) and `fieldParser.ts` lacked an `industry` field and could mistake generic uppercase business words like `REAL ESTATE` for a person's name.

### Changes Implemented
1. **Enhanced Canvas Preprocessing (`src/services/imageProcessing.ts`):**
   - Added automatic upscaling (`MIN_TARGET_DIMENSION = 1200`, up to `2.5×`) for low-resolution images/screenshots while keeping max edge bounded at `1800px`.
   - Added lightweight edge-preserving 3×3 denoise pass (`applyLightDenoise`) to soften JPEG speckles around text on pastel/textured cards.
   - Preserved original untouched image and one-tap scan-without-preprocessing option.
2. **Independent Enhanced Tesseract.js Service (`src/services/tesseractService.ts`):**
   - Split Tesseract logic out of `ocrService.ts`.
   - Added configurable `tessedit_pageseg_mode` (default `PSM 11` Sparse Text for cards with photos/icons, plus `PSM 3` Auto and `PSM 6` Single Block).
   - Configured `preserve_interword_spaces: '1'` and `user_defined_dpi: '300'`.
   - Added `cleanOcrText()` / `cleanSingleOcrLine()` to remove stray icon/arrow/photo noise while preserving unmodified `rawText`.
3. **PaddleOCR.js Integration (`src/services/paddleOCRService.ts`):**
   - Installed official `@paddleocr/paddleocr-js` (`v0.4.2`).
   - Implemented dynamic `import('@paddleocr/paddleocr-js')` so it loads **only** when selected.
   - Configured lightweight `PP-OCRv6_tiny_det` / `PP-OCRv6_tiny_rec` on WebAssembly (`backend: 'wasm'`).
   - Updated `public/sw.js` to cache `paddle-model-ecology.bj.bcebos.com` model files after first download.
   - Added `optimizeDeps.exclude: ['onnxruntime-web']` in `vite.config.ts`.
4. **OCR Engine Selector & Side-by-Side Comparison (`src/services/ocrService.ts`, `ImagePreview.tsx`, `Scanner.tsx`):**
   - Added radio selector: **Tesseract.js**, **PaddleOCR.js**, **Run Both**.
   - `Run Both` executes both engines sequentially (better for mobile RAM) and displays results side by side with confidence, timing, and selection buttons.
5. **Improved Local Field Extraction (`src/services/fieldParser.ts`):**
   - Added `industry` (`INDUSTRY_KEYWORDS`) and `socialLinks` extraction (LinkedIn, Instagram, Facebook, X/Twitter, YouTube, GitHub).
   - Added `NON_NAME_WORDS` and stricter name scoring so lines like `REAL ESTATE` are classified as `industry` and **never** picked as a person's name.
   - Added `llmCandidateLines` output isolating ONLY non-contact/non-address lines.
   - Updated `exportService.ts` and `databaseService.ts` to preserve/search/export optional `industry` and `socialLinks` backwards-compatibly.
6. **Optional Selective LLM Service (`src/services/llmService.ts`, `ContactForm.tsx`, `Settings.tsx`):**
   - Disabled by default; supports **local Ollama** (free, no key) and a user-run **local proxy endpoint** (no secret API keys in browser code).
   - Preview & Confirm modal shows the exact prompt and filtered text before sending; excludes images, phone numbers, emails, websites, addresses, and saved contacts.
   - Strictly validates JSON output (`name`, `company`, `designation`, `industry` as `string | null`) and lets the user review and apply suggestions.

### Bugs Caught & Fixed During Testing
- Adding `'dr.'` to `ADDRESS_KEYWORDS` accidentally classified `Dr. Kavitha Reddy` and `Dr. Meera Thomas` as addresses. Fixed by removing `'dr.'` (keeping `'drive'`) and guarding `isLikelyAddressLine()` with `!NAME_TITLE_PREFIXES.test(line)`.

### Test Results
- `npm test`: **19 / 19 passed** (14 card samples including `LARANA, INC` & social links, PIN guard, duplicate normalization, vCard/CSV/JSON round-trip, `cleanOcrText()` on messy Tesseract output, and `llmService` privacy filter + JSON validator).
- Real browser OCR comparison (Tesseract.js vs PaddleOCR.js vs optional Ollama) on the actual uploaded card image should be run interactively via `http://localhost:5173/` → **Run Both** so timings and recognized text reflect your real hardware without fabrication.

## Iteration 3 — Dot-Matrix Hands Landing Hero (2026-12-27)

- Added `src/components/DotMatrixHands.tsx`: live `<canvas>` LED halftone / dot-matrix animation using the exact reaching-hands luminance sheet (`LA`, `RA`, `LB`, `RB`), 20s counter-phase drift/breathe/roll, glitch-dissolve pose switches, row glitches, center fade, copy quiet zone, and portrait responsiveness.
- Rewrote all hero copy and navigation for **CardVault**:
  - Brand mark + `CardVault` + working nav links (`Scanner`, `Upload`, `Manual`, `History`, `Settings`) + `Open Vault` pill.
  - Headline: *Turning Cards* / *Into Contacts.* with subline and black pill CTA **`Scan a card`** featuring the soft rainbow underglow.
  - Bottom feature strip: `Tesseract`, `PaddleOCR`, `IndexedDB`, `Local AI`, `Offline PWA`, `Zero Cloud`.
- Updated `index.html`, `public/manifest.webmanifest`, and `src/styles/main.css` to the calm `#f7f7f5` / `#111111` monochrome Inter palette.
- Hidden sticky header and bottom navigation solely while on the full-viewport landing hero; all inner workflows (Preview, Crop/Rotate, Engine Selector, Compare Both, Review, AI Preview, History, Settings, Export, PWA) remain intact.
- Verified: `npx tsc --noEmit` (0 errors) and `npm test` (19 / 19 passed).
