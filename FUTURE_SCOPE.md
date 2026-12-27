# CardVault — Future Scope & Roadmap

These features are intentionally **postponed** until the personal MVP is validated on 10–20 real business cards.

## Phase 2 — OCR Accuracy & Computer Vision Upgrades

- Integrate **OpenCV.js** (still 100% browser-side, ₹0 cost).
- Automatic business card boundary / contour detection.
- Perspective correction (warp angled card photos flat).
- Adaptive thresholding (handles uneven shadows across glossy cards).
- Noise removal & morphological sharpening.
- Laplacian variance blur detection before running OCR.
- Expand `fieldParser.ts` rules based on real errors collected in **OCR Accuracy Test Log**.

## Phase 3 — PaddleOCR.js Integration & Engine Comparison

- Implement `PaddleOcrEngine implements OcrEngine` inside `src/services/`.
- Switch engines via `setActiveOcrEngine()` without changing UI, parser, or IndexedDB code.
- Benchmark `Tesseract.js` vs `PaddleOCR.js` on the same 10–20 real business cards:
  - Field-level extraction accuracy (name, phone, email, company, address)
  - Average processing time (seconds per card)
  - Mobile browser RAM consumption & model download size
- Keep whichever engine performs best (or offer a toggle in Settings).

## Phase 4 — Optional Production / Multi-User Expansion

Only consider if you explicitly decide to turn CardVault into a multi-user product:
- Authentication & user accounts
- Organization/team shared vaults
- Cloud database & backend API (e.g., FastAPI / Postgres / Docker / Redis)
- Automatic Google Contacts OAuth sync
- Encrypted cross-device synchronization
- Advanced analytics, voice notes, notifications, and production load testing
