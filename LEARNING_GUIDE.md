# CardVault — Learning Guide (For Students)

This guide explains **what each part does, why it exists, how it works internally, what can go wrong, and how to test or improve it**.

---

## 1. Camera & Gallery (`src/components/CameraCapture.tsx`)

- **What:** Two buttons wired to hidden `<input type="file" accept="image/*" />` elements (`capture="environment"` prefers the rear phone camera).
- **Why:** Native file inputs work across Android & iOS with zero heavy camera libraries and never require a background video stream.
- **Input / Output:** User's `File` → validated MIME/extension & size (≤ 25 MB) → read via `FileReader.readAsDataURL()` → local `data:image/...` string passed to `Scanner.tsx`.
- **Errors to handle:** User denies permission, picks a PDF instead of an image, or chooses an unreadable HEIC image.
- **Future improvement:** Add optional live WebRTC viewfinder with a card-outline frame for steadier shots.

---

## 2. Image Preprocessing (`src/services/imageProcessing.ts`)

- **What:** Uses the browser **Canvas API** to resize, rotate, crop, convert to grayscale, boost contrast, and check image quality.
- **Why:** Business cards photographed on phones often have huge resolution (4000×3000), rotated orientation, colored backgrounds, or shadows. Clean black text on a light background helps Tesseract.js significantly.
- **How it works internally:**
  1. Draws the image onto an off-screen `<canvas>` with rotation applied.
  2. Copies the cropped rectangle scaled down to at most `1600px` on its longest edge.
  3. Loops through every pixel (`ImageData` holds `[R, G, B, A]` values from 0–255).
  4. **Grayscale formula (Rec. 709):** `gray = 0.2126 * R + 0.7152 * G + 0.0722 * B` (weighted because human eyes see green brightest and blue dimmest).
  5. **Contrast boost:** `newVal = (val - 128) * factor + 128`, clamped to `0..255`.
  6. **Quality check:** Computes mean brightness and standard deviation (spread) of brightness across ~20,000 sampled pixels to detect dark, overexposed, or flat photos.
- **Input / Output:** Original `dataUrl` + `PreprocessOptions` → `{ blob, dataUrl, quality }`. The original image is never overwritten!
- **Future improvement:** Phase 2 adds OpenCV.js edge detection, perspective flattening, and adaptive thresholding.

---

## 3. Browser OCR (`src/services/ocrService.ts`)

- **What:** Wraps `tesseract.js` in a clean `OcrEngine` adapter and exports `extractText(image, options)`.
- **Why Web Workers matter:** OCR is CPU-heavy (takes 1–5 seconds on phones). Running it inside a Web Worker keeps scrolling, buttons, and the **Cancel Scan** button responsive instead of freezing the screen.
- **Input / Output:** PNG `Blob` (or `dataUrl`) + language + progress callback + `AbortSignal` → `{ text, confidence, engine, language, durationMs, lines }`.
- **Errors to handle:** First-time offline run before language model is cached, user cancels scan (`AbortError`), corrupted image, or low memory on older phones.
- **Future improvement:** Implement `PaddleOcrEngine` with the exact same interface and compare accuracy, speed, and memory using the built-in OCR Test Log!

---

## 4. Rule-Based Field Parser (`src/services/fieldParser.ts`)

- **What:** Turns raw multi-line OCR text into structured contact fields with **zero AI APIs**.
- **Why extraction order matters:**
  1. **Emails first** — strips `rahul@example.com` completely so its domain is never mistaken for a website.
  2. **Websites next** — any domain still left (even bare `novagrid.io`) is genuinely a website!
  3. **PIN codes** — matches 6-digit Indian PIN codes (`[1-9]\d{5}`) in address context so they never leak into phone numbers.
  4. **Phone numbers** — matches Indian mobile/STD and international formats, separates `mobile` vs `officePhone`, and ignores tax IDs like `GSTIN`.
  5. **Company vs Designation** — checks strong legal suffixes (`Pvt Ltd`, `LLP`, `Technologies`) first, then job titles (`Senior Software Engineer` — prevents `"Software"` inside a job title from misclassifying it as a company!).
  6. **Address & Name** — collects address/city/state/PIN lines, then scores remaining short capitalized lines at the top of the card to pick the most likely name.
- **Honesty rule:** Missing fields stay empty (`""`). Uncertain guesses get `medium` or `low` confidence so `ContactForm.tsx` highlights them in amber.

---

## 5. IndexedDB vs `localStorage` (`src/services/databaseService.ts`)

| Feature | `localStorage` | `IndexedDB` (`CardVaultDB`) |
| --- | --- | --- |
| Storage size | Small (~5 MB max) | Large (tens to hundreds of MB) |
| Data type | Strings only (needs `JSON.stringify`) | Native JS objects, blobs, arrays |
| Execution | Synchronous (blocks UI thread) | Asynchronous (never freezes UI) |
| Indexes & search | None | Supports indexes (`name`, `company`, `email`, `createdAt`) |
| Best use in CardVault | Tiny settings flags (`settingsService.ts`) | All contacts, optional card photos, test logs |

- **Why separate `cardImages` store?** So loading the History list never has to read large base64 photos from disk unless you actually open a specific contact!

---

## 6. Duplicate Detection (`src/services/duplicateService.ts`)

- Strips formatting from phone numbers so `+91 98765 43210`, `+91-98765-43210`, and `09876543210` all normalize to `9876543210`.
- Compares phone numbers, lowercased emails, and normalized `name + company`.
- Never silently overwrites existing contacts — always asks via `DuplicateModal.tsx`.

---

## 7. Exports, vCard & Link Safety (`src/services/exportService.ts`)

- **vCard 3.0 (`.vcf`):** Plain text format understood natively by Android Contacts, Google Contacts import, and iPhone Contacts.
- **CSV (`.csv`):** Properly quotes/escapes commas, quotes, and newlines for Excel/Sheets.
- **JSON Backup (`.json`):** Full snapshot of contacts, optional stored images, and OCR test logs.
- **URL Validation:** `safeExternalUrl()` rejects dangerous schemes like `javascript:` and ensures only `http:`/`https:` links open externally.

---

## 8. How to Test Your Own Real Business Cards (Step 15)

1. Gather 10–20 real physical business cards (matte, glossy, dark background, bilingual, vertical, two-sided).
2. Scan each card in CardVault.
3. On the **Review** screen, tap **Record Accuracy Test** before saving.
4. Tap any field OCR got wrong; the app automatically counts manual edits, OCR confidence, and processing time.
5. Open **Settings → OCR Accuracy Test Log** to review real measured patterns (no fabricated numbers!).

---

## 9. How to Improve It Yourself Next

- Add more Indian city names or company words directly to `CITY`/`COMPANY_KEYWORDS` in `src/services/fieldParser.ts` and add a test case in `tests/sampleCards.ts`.
- Experiment with grayscale on/off and contrast slider values on glossy or dark cards.
- Compare `eng` vs `eng+hin` / `eng+kan` / `eng+tel` / `eng+tam` on bilingual cards.
