import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { CameraCapture } from '../components/CameraCapture.tsx';
import { ContactForm } from '../components/ContactForm.tsx';
import { ContactTable } from '../components/ContactTable.tsx';
import { DotMatrixHands } from '../components/DotMatrixHands.tsx';
import { DuplicateModal } from '../components/DuplicateModal.tsx';
import { ImagePreview } from '../components/ImagePreview.tsx';
import {
  addContact,
  addScanLog,
  saveCardImage,
  updateContact,
} from '../services/databaseService.ts';
import { findDuplicates } from '../services/duplicateService.ts';
import { parseBusinessCardText } from '../services/fieldParser.ts';
import {
  compressForStorage,
  DEFAULT_MAX_DIMENSION,
  fileToDataUrl,
  preprocessImage,
  validateImageFile,
} from '../services/imageProcessing.ts';
import { extractText, runBothEngines } from '../services/ocrService.ts';
import type {
  AppSettings,
  Contact,
  ContactDraft,
  DualOcrResult,
  DuplicateMatch,
  FieldKey,
  OcrEngineMode,
  OcrProgress,
  OcrResult,
  ParsedFields,
  PreprocessOptions,
} from '../types/contact.ts';

interface ScannerProps {
  contacts: Contact[];
  settings: AppSettings;
  canInstall: boolean;
  onInstallApp: () => void;
  onContactsChanged: () => Promise<void>;
  onOpenContact: (contact: Contact) => void;
  onEditContact: (contact: Contact) => void;
  onDeleteContact: (contact: Contact) => Promise<void>;
  onNotify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
  onGoToHistory: () => void;
  onGoToMyCard: () => void;
  onGoToSettings: () => void;
  needsAuth?: boolean;
  onRequireAuth?: () => void;
  onContactSaved: (contact: Contact) => void;
  onSaveContact?: (
    draft: ContactDraft,
    images: { frontDataUrl?: string | null; backDataUrl?: string | null },
  ) => Promise<Contact>;
  onUpdateContact?: (
    id: string,
    draft: ContactDraft,
    images: { frontDataUrl?: string | null; backDataUrl?: string | null },
  ) => Promise<Contact>;
  onHeroVisibilityChange?: (visible: boolean) => void;
}

type ScannerMode = 'home' | 'preview' | 'compare' | 'review';
type CardSide = 'front' | 'back';

function emptyDraft(): ContactDraft {
  return {
    name: '',
    designation: '',
    company: '',
    industry: '',
    mobile: '',
    officePhone: '',
    email: '',
    website: '',
    socialLinks: '',
    address: '',
    pinCode: '',
    notes: '',
    eventTag: '',
  };
}

function defaultPreprocess(settings: AppSettings): PreprocessOptions {
  return {
    rotation: 0,
    crop: null,
    grayscale: settings.defaultGrayscale,
    contrast: settings.defaultContrast,
    autoUpscale: settings.defaultAutoUpscale,
    denoise: settings.defaultDenoise,
    psm: settings.tesseractPsm,
    maxDimension: DEFAULT_MAX_DIMENSION,
  };
}

export function Scanner({
  contacts,
  settings,
  canInstall,
  onInstallApp,
  onContactsChanged,
  onOpenContact,
  onEditContact,
  onDeleteContact,
  onNotify,
  onGoToHistory,
  onGoToMyCard,
  onGoToSettings,
  needsAuth = false,
  onRequireAuth,
  onContactSaved,
  onSaveContact,
  onUpdateContact,
  onHeroVisibilityChange,
}: ScannerProps) {
  const [mode, setMode] = useState<ScannerMode>('home');
  const [activeSide, setActiveSide] = useState<CardSide>('front');
  const [engineMode, setEngineMode] = useState<OcrEngineMode>(settings.ocrEngine);

  const [frontImage, setFrontImage] = useState<string | null>(null);
  const [backImage, setBackImage] = useState<string | null>(null);
  const [frontOptions, setFrontOptions] = useState<PreprocessOptions>(() =>
    defaultPreprocess(settings),
  );
  const [backOptions, setBackOptions] = useState<PreprocessOptions>(() =>
    defaultPreprocess(settings),
  );

  // OCR state
  const [isScanning, setIsScanning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgress | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrResult | null>(null);
  const [dualResult, setDualResult] = useState<DualOcrResult | null>(null);
  const [parsed, setParsed] = useState<ParsedFields | null>(null);
  const [reviewDraft, setReviewDraft] = useState<ContactDraft>(emptyDraft());
  const abortRef = useRef<AbortController | null>(null);

  // Duplicate warning & save lock (prevents accidental double-click duplicates)
  const [pendingDraft, setPendingDraft] = useState<ContactDraft | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatch[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  // Hidden camera & gallery inputs for the hero CTA buttons
  const heroCameraRef = useRef<HTMLInputElement>(null);
  const heroGalleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onHeroVisibilityChange?.(mode === 'home');
    return () => onHeroVisibilityChange?.(false);
  }, [mode, onHeroVisibilityChange]);

  const triggerCamera = () => {
    if (needsAuth && onRequireAuth) {
      onRequireAuth();
      return;
    }
    heroCameraRef.current?.click();
  };

  const triggerUpload = () => {
    if (needsAuth && onRequireAuth) {
      onRequireAuth();
      return;
    }
    heroGalleryRef.current?.click();
  };

  const triggerManual = () => {
    if (needsAuth && onRequireAuth) {
      onRequireAuth();
      return;
    }
    handleManualEntry();
  };

  const handleHeroFileInput = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      onNotify(err, 'error');
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      handleImageSelected('front', dataUrl);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : 'Could not read image.', 'error');
    }
  };

  const resetScanner = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsScanning(false);
    setOcrProgress(null);
    setOcrResult(null);
    setDualResult(null);
    setParsed(null);
    setFrontImage(null);
    setBackImage(null);
    setActiveSide('front');
    setFrontOptions(defaultPreprocess(settings));
    setBackOptions(defaultPreprocess(settings));
    setReviewDraft(emptyDraft());
    setPendingDraft(null);
    setDuplicateMatches([]);
    setMode('home');
  };

  const handleImageSelected = (side: CardSide, dataUrl: string) => {
    if (side === 'front') {
      setFrontImage(dataUrl);
      setFrontOptions(defaultPreprocess(settings));
    } else {
      setBackImage(dataUrl);
      setBackOptions(defaultPreprocess(settings));
    }
    setActiveSide(side);
    setMode('preview');
  };

  const handleRemoveSide = (side: CardSide) => {
    if (side === 'front') {
      setFrontImage(null);
      if (backImage) setActiveSide('back');
      else resetScanner();
    } else {
      setBackImage(null);
      if (frontImage) setActiveSide('front');
      else resetScanner();
    }
  };

  const handleManualEntry = () => {
    setFrontImage(null);
    setBackImage(null);
    setOcrResult(null);
    setDualResult(null);
    setParsed(null);
    setReviewDraft(emptyDraft());
    setMode('review');
  };

  const proceedToReview = (result: OcrResult) => {
    const parsedFields = parseBusinessCardText(result.text);
    setOcrResult(result);
    setParsed(parsedFields);
    setReviewDraft({
      ...parsedFields.fields,
      notes: '',
      eventTag: '',
    });
    setMode('review');

    if (!result.text) {
      onNotify(
        'No text was detected. Try rotating, cropping closer, switching PSM, or trying PaddleOCR.js.',
        'warning',
      );
    } else {
      onNotify(
        `${result.engine} finished in ${(result.durationMs / 1000).toFixed(2)}s. Review and confirm before saving.`,
        'success',
      );
    }
  };

  const handleRunOcr = async (usePreprocessing: boolean) => {
    const sides: Array<{ side: CardSide; url: string; opts: PreprocessOptions }> = [];
    if (frontImage) sides.push({ side: 'front', url: frontImage, opts: frontOptions });
    if (backImage) sides.push({ side: 'back', url: backImage, opts: backOptions });
    if (sides.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsScanning(true);
    setDualResult(null);
    setOcrProgress({ status: 'Preparing image…', progress: 0.05 });

    try {
      // Prepare inputs (one per side, Front + optional Back)
      const preparedInputs: Array<{ side: CardSide; input: Blob | string; opts: PreprocessOptions }> = [];
      for (const s of sides) {
        if (controller.signal.aborted) break;
        if (usePreprocessing) {
          setOcrProgress({ status: `Enhancing ${s.side} image…`, progress: 0.08 });
          const processed = await preprocessImage(s.url, s.opts);
          preparedInputs.push({ side: s.side, input: processed.blob, opts: s.opts });
        } else {
          preparedInputs.push({ side: s.side, input: s.url, opts: s.opts });
        }
      }

      if (controller.signal.aborted) return;

      // SIDE-BY-SIDE COMPARE MODE
      if (engineMode === 'both') {
        const primary = preparedInputs[0];
        const dual = await runBothEngines(primary.input, {
          language: settings.ocrLanguage,
          psm: primary.opts.psm ?? settings.tesseractPsm,
          signal: controller.signal,
          onProgress: (p) => setOcrProgress(p),
        });

        if (controller.signal.aborted) return;

        // If a back side also exists, append it sequentially to whichever engine succeeded
        if (preparedInputs.length > 1) {
          const back = preparedInputs[1];
          if (dual.tesseract) {
            const bt = await extractText(back.input, { language: settings.ocrLanguage, psm: back.opts.psm, signal: controller.signal }, 'tesseract');
            dual.tesseract = {
              ...dual.tesseract,
              rawText: `${dual.tesseract.rawText}\n\n${bt.rawText}`.trim(),
              text: `${dual.tesseract.text}\n\n${bt.text}`.trim(),
              durationMs: dual.tesseract.durationMs + bt.durationMs,
              lines: [...dual.tesseract.lines, ...bt.lines],
            };
          }
          if (dual.paddle) {
            const bp = await extractText(back.input, { language: settings.ocrLanguage, signal: controller.signal }, 'paddle');
            dual.paddle = {
              ...dual.paddle,
              rawText: `${dual.paddle.rawText}\n\n${bp.rawText}`.trim(),
              text: `${dual.paddle.text}\n\n${bp.text}`.trim(),
              durationMs: dual.paddle.durationMs + bp.durationMs,
              lines: [...dual.paddle.lines, ...bp.lines],
            };
          }
        }

        setDualResult(dual);
        setMode('compare');
        onNotify('Both engines finished! Compare the outputs and pick the best one.', 'info');
        return;
      }

      // SINGLE ENGINE MODE (Tesseract.js OR PaddleOCR.js)
      const combinedRaw: string[] = [];
      const combinedClean: string[] = [];
      const combinedLines: string[] = [];
      let totalDuration = 0;
      let confSum = 0;
      let engineId = engineMode === 'paddle' ? 'paddleocr.js' : 'tesseract.js';
      let note: string | undefined;

      for (let i = 0; i < preparedInputs.length; i++) {
        const current = preparedInputs[i];
        if (controller.signal.aborted) break;

        const result = await extractText(
          current.input,
          {
            language: settings.ocrLanguage,
            psm: current.opts.psm ?? settings.tesseractPsm,
            signal: controller.signal,
            onProgress: (p) => {
              const labelPrefix = preparedInputs.length > 1 ? `[${current.side.toUpperCase()}] ` : '';
              setOcrProgress({
                status: `${labelPrefix}${p.status}`,
                progress: (i + p.progress) / preparedInputs.length,
              });
            },
          },
          engineMode === 'paddle' ? 'paddle' : 'tesseract',
        );

        engineId = result.engine;
        note = result.note;
        totalDuration += result.durationMs;
        confSum += result.confidence;
        if (result.rawText) combinedRaw.push(result.rawText);
        if (result.text) combinedClean.push(result.text);
        combinedLines.push(...result.lines);
      }

      if (controller.signal.aborted) return;

      proceedToReview({
        rawText: combinedRaw.join('\n\n'),
        text: combinedClean.join('\n\n'),
        confidence: preparedInputs.length > 0 ? Math.round(confSum / preparedInputs.length) : 0,
        engine: engineId,
        language: settings.ocrLanguage,
        durationMs: totalDuration,
        lines: combinedLines,
        note,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNotify('Scan cancelled.', 'info');
      } else {
        onNotify(
          err instanceof Error
            ? err.message
            : 'OCR failed. Please try another engine or a clearer image.',
          'error',
        );
      }
    } finally {
      setIsScanning(false);
      setOcrProgress(null);
      abortRef.current = null;
    }
  };

  const handleCancelOcr = () => {
    abortRef.current?.abort();
  };

  const maybeSaveImages = async (contactId: string) => {
    if (!settings.storeCardImages) return;
    if (!frontImage && !backImage) return;
    try {
      const front = frontImage
        ? await compressForStorage(frontImage)
        : backImage
          ? await compressForStorage(backImage)
          : '';
      const back = frontImage && backImage ? await compressForStorage(backImage) : undefined;
      if (front) await saveCardImage(contactId, front, back);
    } catch {
      onNotify('Contact saved, but card photo could not be stored locally.', 'warning');
    }
  };

  const persistNewContact = async (draft: ContactDraft) => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      let saved: Contact;
      if (onSaveContact) {
        saved = await onSaveContact(draft, {
          frontDataUrl: frontImage,
          backDataUrl: backImage,
        });
      } else {
        saved = await addContact(draft);
        await maybeSaveImages(saved.id);
      }
      await onContactsChanged();
      resetScanner();
      onContactSaved(saved);
    } finally {
      setIsSaving(false);
    }
  };

  const handleReviewSubmit = async (draft: ContactDraft) => {
    if (isSaving) return;
    const matches = findDuplicates(draft, contacts);
    if (matches.length > 0) {
      setPendingDraft(draft);
      setDuplicateMatches(matches);
      return;
    }
    try {
      await persistNewContact(draft);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not save contact. Your changes are kept — please retry.',
        'error',
      );
    }
  };

  const handleUpdateDuplicate = async (existingId: string) => {
    if (!pendingDraft || isSaving) return;
    setIsSaving(true);
    try {
      let updated: Contact;
      if (onUpdateContact) {
        updated = await onUpdateContact(existingId, pendingDraft, {
          frontDataUrl: frontImage,
          backDataUrl: backImage,
        });
      } else {
        updated = await updateContact(existingId, pendingDraft);
        await maybeSaveImages(existingId);
      }
      await onContactsChanged();
      resetScanner();
      onContactSaved(updated);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not update existing contact.',
        'error',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSeparately = async () => {
    if (!pendingDraft) return;
    try {
      await persistNewContact(pendingDraft);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save contact.', 'error');
    }
  };

  const handleLogTestResult = async (payload: {
    cardLabel: string;
    incorrectFields: FieldKey[];
    manualCorrections: number;
    notes: string;
  }) => {
    if (!ocrResult) return;
    await addScanLog({
      cardLabel: payload.cardLabel,
      engine: ocrResult.engine,
      language: ocrResult.language,
      durationMs: ocrResult.durationMs,
      ocrConfidence: ocrResult.confidence,
      incorrectFields: payload.incorrectFields,
      manualCorrections: payload.manualCorrections,
      notes: payload.notes,
    });
    onNotify('OCR accuracy observation saved to Settings.', 'success');
  };

  const recentContacts = contacts.slice(0, 3);
  const activeImage = activeSide === 'front' ? frontImage : backImage;
  const activeOptions = activeSide === 'front' ? frontOptions : backOptions;
  const setActiveOptions = activeSide === 'front' ? setFrontOptions : setBackOptions;

  return (
    <div>
      {/* FULL-VIEWPORT DOT-MATRIX HANDS LANDING HERO */}
      {mode === 'home' && (
        <div className="hero-page">
          <input
            ref={heroCameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="visually-hidden"
            onChange={(e) => void handleHeroFileInput(e)}
          />
          <input
            ref={heroGalleryRef}
            type="file"
            accept="image/*"
            className="visually-hidden"
            onChange={(e) => void handleHeroFileInput(e)}
          />

          <section className="hero">
            <DotMatrixHands />

            <nav className="hero-nav" aria-label="CardVault navigation">
              <button
                type="button"
                className="hero-brand"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                <svg
                  width="16"
                  height="18"
                  viewBox="0 0 16 18"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M2 0h4v18H2zM7 9c3-1 5-4 6-9h3c-1 5-3 8-6 9 3 1 5 4 6 9h-3c-1-5-3-8-6-9z" />
                </svg>
                <span>CardVault</span>
              </button>

              <div className="hero-nav-links">
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={triggerCamera}
                >
                  Scanner
                </button>
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={triggerUpload}
                >
                  Upload
                </button>
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={triggerManual}
                >
                  Manual
                </button>
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={onGoToHistory}
                >
                  History{contacts.length > 0 ? ` (${contacts.length})` : ''}
                </button>
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={onGoToMyCard}
                >
                  My Card
                </button>
                <button
                  type="button"
                  className="hero-nav-link"
                  onClick={onGoToSettings}
                >
                  Settings
                </button>
                {canInstall && (
                  <button
                    type="button"
                    className="hero-nav-link"
                    onClick={onInstallApp}
                  >
                    Install
                  </button>
                )}
              </div>

              <button
                type="button"
                className="hero-nav-pill"
                onClick={needsAuth && onRequireAuth ? onRequireAuth : onGoToHistory}
              >
                {needsAuth ? 'Sign In' : 'Open Vault'}
              </button>
            </nav>

            <div className="hero-copy">
              <h1>
                <span className="hero-muted-line">Turning Cards</span>
                Into Contacts.
              </h1>

              <div className="hero-cta">
                <button
                  type="button"
                  className="hero-cta-btn"
                  onClick={triggerCamera}
                >
                  Scan a card
                </button>
              </div>
            </div>

            <div className="hero-logos" aria-label="Built-in local capabilities">
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M10 1l8 4.5v9L10 19l-8-4.5v-9zM10 6l-4 2.3v4.4L10 15l4-2.3V8.3z" />
                </svg>
                <span>Tesseract</span>
              </span>
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M10 1l9 4-9 4-9-4zm-9 8l9 4 9-4v3l-9 4-9-4zm0 5l9 4 9-4v2l-9 4-9-4z" />
                </svg>
                <span>PaddleOCR</span>
              </span>
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M10 1a9 9 0 110 18 9 9 0 010-18zm0 3a6 6 0 100 12 6 6 0 000-12zm0 3a3 3 0 110 6 3 3 0 010-6z" />
                </svg>
                <span>IndexedDB</span>
              </span>
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M1 17L7 6l3 5 3-7 6 13z" />
                </svg>
                <span>Local AI</span>
              </span>
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M1 5q4.5-3 9 0t9 0v3q-4.5 3-9 0t-9 0zm0 7q4.5-3 9 0t9 0v3q-4.5 3-9 0t-9 0z" />
                </svg>
                <span>Offline PWA</span>
              </span>
              <span className="hero-logo-item">
                <svg width="17" height="17" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                  <path d="M3 15c0-7 5-12 14-12-1 9-6 14-13 13l-1 2-2-1z" />
                </svg>
                <span>Zero Cloud</span>
              </span>
            </div>
          </section>

          {recentContacts.length > 0 && (
            <section className="hero-below-fold">
              <div className="card">
                <div className="section-header">
                  <h2 className="section-title">Recently Saved</h2>
                  <button type="button" className="btn-link" onClick={onGoToHistory}>
                    View all ({contacts.length})
                  </button>
                </div>
                <ContactTable
                  contacts={recentContacts}
                  onView={onOpenContact}
                  onEdit={onEditContact}
                  onDelete={(c) => void onDeleteContact(c)}
                  responsiveTable={false}
                />
              </div>
            </section>
          )}
        </div>
      )}

      {/* PREVIEW & ENGINE SELECT VIEW */}
      {mode === 'preview' && (
        <section className="card">
          <div className="section-header">
            <div className="side-tabs" role="tablist" aria-label="Card side">
              <button
                type="button"
                role="tab"
                aria-selected={activeSide === 'front'}
                className={`side-tab ${activeSide === 'front' ? 'active' : ''}`}
                onClick={() => setActiveSide('front')}
                disabled={isScanning}
              >
                Front {frontImage ? '✓' : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeSide === 'back'}
                className={`side-tab ${activeSide === 'back' ? 'active' : ''}`}
                onClick={() => setActiveSide('back')}
                disabled={isScanning}
              >
                Back {backImage ? '✓' : ''}
              </button>
            </div>
            <button
              type="button"
              className="btn-link"
              onClick={resetScanner}
              disabled={isScanning}
            >
              Start Over
            </button>
          </div>

          {activeImage ? (
            <ImagePreview
              label={activeSide === 'front' ? 'Front' : 'Back'}
              sourceDataUrl={activeImage}
              options={activeOptions}
              engineMode={engineMode}
              onEngineModeChange={setEngineMode}
              onOptionsChange={setActiveOptions}
              onRetake={() => handleRemoveSide(activeSide)}
              onRemove={() => handleRemoveSide(activeSide)}
              onRunOcr={(usePrep) => void handleRunOcr(usePrep)}
              isProcessing={isScanning}
            />
          ) : (
            <div className="empty-state">
              <p className="muted" style={{ marginTop: 0 }}>
                Optional: add the {activeSide} side of the card if it has extra contact details.
              </p>
              <CameraCapture
                sideLabel={activeSide === 'front' ? 'Front' : 'Back'}
                onImageSelected={(url) => handleImageSelected(activeSide, url)}
                onError={(msg) => onNotify(msg, 'error')}
                disabled={isScanning}
              />
            </div>
          )}

          {isScanning && ocrProgress && (
            <div className="progress-box" role="status" aria-live="polite">
              <div className="progress-header">
                <span>{ocrProgress.status}</span>
                <span>{Math.round(ocrProgress.progress * 100)}%</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.max(4, Math.round(ocrProgress.progress * 100))}%` }}
                />
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm btn-block"
                onClick={handleCancelOcr}
              >
                Cancel Scan
              </button>
            </div>
          )}
        </section>
      )}

      {/* SIDE-BY-SIDE COMPARISON VIEW */}
      {mode === 'compare' && dualResult && (
        <section className="card">
          <div className="section-header">
            <div>
              <h2 className="card-title" style={{ marginBottom: 2 }}>
                Compare OCR Results
              </h2>
              <span className="muted small">
                Choose the cleaner text to run local field extraction.
              </span>
            </div>
            <button type="button" className="btn-link" onClick={() => setMode('preview')}>
              Back
            </button>
          </div>

          <div className="compare-grid">
            {/* Tesseract Panel */}
            <div className="compare-panel">
              <div className="section-header" style={{ marginBottom: 0 }}>
                <strong>Tesseract.js</strong>
                {dualResult.tesseract && (
                  <span className="meta-pill">
                    {dualResult.tesseract.confidence}% · {(dualResult.tesseract.durationMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>
              {dualResult.tesseract ? (
                <>
                  <div className="raw-ocr-box">
                    {dualResult.tesseract.text || '(empty)'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm btn-block"
                    onClick={() => proceedToReview(dualResult.tesseract!)}
                  >
                    Use Tesseract Result
                  </button>
                </>
              ) : (
                <div className="status-banner error" style={{ margin: 0 }}>
                  <span>{dualResult.tesseractError ?? 'Failed to run Tesseract.js.'}</span>
                </div>
              )}
            </div>

            {/* PaddleOCR Panel */}
            <div className="compare-panel">
              <div className="section-header" style={{ marginBottom: 0 }}>
                <strong>PaddleOCR.js</strong>
                {dualResult.paddle && (
                  <span className="meta-pill">
                    {dualResult.paddle.confidence}% · {(dualResult.paddle.durationMs / 1000).toFixed(2)}s
                  </span>
                )}
              </div>
              {dualResult.paddle ? (
                <>
                  <div className="raw-ocr-box">
                    {dualResult.paddle.text || '(empty)'}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm btn-block"
                    onClick={() => proceedToReview(dualResult.paddle!)}
                  >
                    Use PaddleOCR Result
                  </button>
                </>
              ) : (
                <div className="status-banner error" style={{ margin: 0 }}>
                  <span>{dualResult.paddleError ?? 'Failed to run PaddleOCR.js.'}</span>
                </div>
              )}
            </div>
          </div>

          <div className="btn-row" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setMode('preview')}>
              Adjust Image &amp; Retry
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={handleManualEntry}>
              Enter Manually
            </button>
          </div>
        </section>
      )}

      {/* REVIEW & EDIT VIEW */}
      {mode === 'review' && (
        <ContactForm
          initialDraft={reviewDraft}
          confidence={parsed?.confidence}
          warnings={parsed?.warnings}
          unmatchedLines={parsed?.unmatchedLines}
          llmCandidateLines={parsed?.llmCandidateLines}
          llmSettings={settings.llm}
          ocrResult={ocrResult}
          frontImageUrl={frontImage}
          backImageUrl={backImage}
          submitLabel={isSaving ? 'Saving…' : 'Save Contact'}
          onSubmit={(draft) => void handleReviewSubmit(draft)}
          onRescan={
            dualResult
              ? () => setMode('compare')
              : frontImage || backImage
                ? () => setMode('preview')
                : undefined
          }
          onRetake={frontImage || backImage ? resetScanner : undefined}
          onCancel={resetScanner}
          onLogTestResult={ocrResult ? handleLogTestResult : undefined}
        />
      )}

      {duplicateMatches.length > 0 && (
        <DuplicateModal
          matches={duplicateMatches}
          onUpdateExisting={(id) => void handleUpdateDuplicate(id)}
          onSaveSeparately={() => void handleSaveSeparately()}
          onCancel={() => {
            setDuplicateMatches([]);
            setPendingDraft(null);
          }}
        />
      )}
    </div>
  );
}
