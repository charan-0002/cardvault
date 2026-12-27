# CardVault — Project Specification

## Objective

Build a personal, mobile-friendly Progressive Web Application (PWA) to scan physical business cards, extract contact fields automatically using browser-side OCR, allow manual correction, prevent duplicates, and save contacts locally for daily use and evaluation.

## Non-Negotiable Constraints

- **Cost:** ₹0 to build and run on existing laptop & phone.
- **No paid APIs / AI APIs / API keys:** No Gemini, Claude, OpenAI, or cloud OCR.
- **No backend server or cloud database.**
- **Single personal user:** No login, auth, roles, organization management, or multi-user architecture.
- **No APK / Play Store build:** Delivered as a mobile web app / PWA.
- **Privacy:** All OCR processing and contact storage occur inside the browser. No business card images are uploaded externally.
- **Do not publish publicly** without explicit permission.
- **Modularity:** Start with `tesseract.js`; keep the OCR interface cleanly swappable for `PaddleOCR.js`.

## Technology Stack

| Technology | Role |
| --- | --- |
| React 19 | User interface & state |
| TypeScript | Strict typing & maintainable logic |
| Vite 6 | Dev server & production bundler |
| Pure CSS | Lightweight responsive white & blue UI |
| Tesseract.js 6 | Browser-side OCR inside a Web Worker |
| Canvas API | Resize, rotate, crop, grayscale, contrast, quality check |
| Regular Expressions | Rule-based field categorization |
| IndexedDB (`CardVaultDB`) | Local structured database + optional card images |
| Service Worker (`sw.js`) | Offline app shell & cached OCR model files |
| PWA Manifest | Mobile home-screen installation |

## Runtime Dependencies (Minimal)

Only **3** runtime packages: `react`, `react-dom`, `tesseract.js`.

## Success Criteria for MVP

The 6 core flows work reliably on your mobile phone:
1. Capture Card (or upload photo)
2. Read Text (local Tesseract.js OCR)
3. Categorize Information (regex + heuristic parser)
4. Review and Correct (with uncertain field highlights & duplicate check)
5. Save Contact (locally in IndexedDB)
6. View History (search, sort, quick actions, export `.vcf` / `.csv` / `.json`)
