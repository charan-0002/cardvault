# Local OCR Resources (`public/ocr/`)

By default, CardVault uses `tesseract.js` v6, which downloads its public OCR WebAssembly core and language model (`*.traineddata.gz`) once and caches them inside the browser via the Service Worker (`cardvault-ocr-v1`) so subsequent scans work completely offline.

**Privacy reminder:** Your business card photos are **never** uploaded anywhere. Only public model files are fetched once.

## Optional: 100% Self-Hosted / Air-Gapped Mode

If you later want zero external requests even on the very first run, copy these files here:
- `worker.min.js` (from `node_modules/tesseract.js/dist/`)
- `tesseract-core-lstm.wasm` & `.js` (from `node_modules/tesseract.js-core/`)
- `eng.traineddata.gz` (from `@tesseract.js-data/eng`)

Then pass `workerPath: '/ocr/worker.min.js'`, `corePath: '/ocr/'`, and `langPath: '/ocr/'` in `src/services/ocrService.ts`.
