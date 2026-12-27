import { useEffect, useRef, useState, type PointerEvent } from 'react';
import {
  checkImageQuality,
  preprocessImage,
} from '../services/imageProcessing.ts';
import type {
  CropRect,
  ImageQualityReport,
  OcrEngineMode,
  PreprocessOptions,
  TesseractPsm,
} from '../types/contact.ts';

interface ImagePreviewProps {
  label: string;
  sourceDataUrl: string;
  options: PreprocessOptions;
  engineMode: OcrEngineMode;
  onEngineModeChange: (mode: OcrEngineMode) => void;
  onOptionsChange: (next: PreprocessOptions) => void;
  onRetake: () => void;
  onRemove: () => void;
  onRunOcr: (usePreprocessing: boolean) => void;
  isProcessing: boolean;
}

/**
 * Clean mobile-first card preview:
 * - Rotate & drag-to-crop controls front and center
 * - Quality warnings ONLY when something actually needs attention
 * - Compact OCR engine selector
 * - Fine-tuning knobs tucked behind a quiet "Image options" toggle
 */
export function ImagePreview({
  label,
  sourceDataUrl,
  options,
  engineMode,
  onEngineModeChange,
  onOptionsChange,
  onRetake,
  onRemove,
  onRunOcr,
  isProcessing,
}: ImagePreviewProps) {
  const [rotatedPreviewUrl, setRotatedPreviewUrl] = useState<string>(sourceDataUrl);
  const [processedPreviewUrl, setProcessedPreviewUrl] = useState<string>(sourceDataUrl);
  const [quality, setQuality] = useState<ImageQualityReport | null>(null);
  const [isCropMode, setIsCropMode] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftCrop, setDraftCrop] = useState<CropRect | null>(options.crop);

  const cropContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftCrop(options.crop);
  }, [options.crop]);

  useEffect(() => {
    let cancelled = false;
    void checkImageQuality(sourceDataUrl).then((report) => {
      if (!cancelled) setQuality(report);
    });
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl]);

  useEffect(() => {
    let cancelled = false;
    void preprocessImage(sourceDataUrl, {
      rotation: options.rotation,
      crop: null,
      grayscale: false,
      contrast: 1,
      autoUpscale: false,
      denoise: false,
      maxDimension: 1200,
    })
      .then((res) => {
        if (!cancelled) setRotatedPreviewUrl(res.dataUrl);
      })
      .catch(() => {
        if (!cancelled) setRotatedPreviewUrl(sourceDataUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl, options.rotation]);

  useEffect(() => {
    let cancelled = false;
    void preprocessImage(sourceDataUrl, {
      ...options,
      maxDimension: 1200,
    })
      .then((res) => {
        if (!cancelled) {
          setProcessedPreviewUrl(res.dataUrl);
          setQuality(res.quality);
        }
      })
      .catch(() => {
        if (!cancelled) setProcessedPreviewUrl(sourceDataUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [sourceDataUrl, options]);

  const handleRotate = (delta: 90 | -90) => {
    const next = ((((options.rotation + delta) % 360) + 360) % 360) as 0 | 90 | 180 | 270;
    onOptionsChange({ ...options, rotation: next, crop: null });
    setDraftCrop(null);
  };

  const getRelativePoint = (event: PointerEvent<HTMLDivElement>) => {
    const rect = cropContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!isCropMode) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const pt = getRelativePoint(event);
    setDragStart(pt);
    setDraftCrop({ x: pt.x, y: pt.y, width: 0.01, height: 0.01 });
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!isCropMode || !dragStart) return;
    const pt = getRelativePoint(event);
    setDraftCrop({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      width: Math.abs(pt.x - dragStart.x),
      height: Math.abs(pt.y - dragStart.y),
    });
  };

  const handlePointerUp = () => {
    if (!isCropMode || !dragStart) return;
    setDragStart(null);
    if (draftCrop && draftCrop.width >= 0.08 && draftCrop.height >= 0.08) {
      onOptionsChange({ ...options, crop: draftCrop });
    }
  };

  const activePreview = isCropMode ? rotatedPreviewUrl : processedPreviewUrl;

  const primaryBtnLabel =
    engineMode === 'both'
      ? 'Compare Both Engines'
      : engineMode === 'paddle'
        ? 'Extract Text (PaddleOCR)'
        : 'Extract Text';

  return (
    <div>
      <div className="section-header">
        <span className="section-title">{label} Side</span>
        <div className="btn-row">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={onRetake}
            disabled={isProcessing}
          >
            Retake
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={onRemove}
            disabled={isProcessing}
          >
            Remove
          </button>
        </div>
      </div>

      <div className="preview-stage">
        <div
          ref={cropContainerRef}
          className={isCropMode ? 'crop-wrapper' : ''}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        >
          <img src={activePreview} alt={`${label} side of business card`} draggable={false} />
          {isCropMode && draftCrop && (
            <div
              className="crop-box"
              style={{
                left: `${draftCrop.x * 100}%`,
                top: `${draftCrop.y * 100}%`,
                width: `${draftCrop.width * 100}%`,
                height: `${draftCrop.height * 100}%`,
              }}
            />
          )}
        </div>
      </div>

      {isCropMode && (
        <p className="muted small" style={{ marginTop: 8 }}>
          Drag across the text area, then tap <strong>Apply Crop</strong>.
        </p>
      )}

      {quality && !quality.isOk && (
        <div className="status-banner warning" style={{ marginTop: 12, marginBottom: 0 }}>
          <div>
            <strong>Tip for better text reading</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {quality.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Essential controls only */}
      <div className="btn-row" style={{ marginTop: 12, alignItems: 'center' }}>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => handleRotate(-90)}
          disabled={isProcessing}
        >
          ↺ Left
        </button>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => handleRotate(90)}
          disabled={isProcessing}
        >
          ↻ Right
        </button>
        <button
          type="button"
          className={`btn btn-sm ${isCropMode ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => setIsCropMode((prev) => !prev)}
          disabled={isProcessing}
        >
          {isCropMode ? 'Apply Crop' : 'Crop'}
        </button>
        {options.crop && (
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              onOptionsChange({ ...options, crop: null });
              setDraftCrop(null);
            }}
            disabled={isProcessing}
          >
            Reset
          </button>
        )}
        <button
          type="button"
          className="btn-link"
          style={{ marginLeft: 'auto', fontSize: '0.84rem' }}
          onClick={() => setShowAdvanced((prev) => !prev)}
          disabled={isProcessing}
        >
          {showAdvanced ? 'Hide options' : 'Options'}
        </button>
      </div>

      {/* Collapsed optional tuning controls */}
      {showAdvanced && (
        <div style={{ marginTop: 12 }}>
          <div className="control-grid">
            <div className="control-box">
              <label className="toggle-row" htmlFor="cv-grayscale-toggle">
                <span className="control-label" style={{ marginBottom: 0 }}>
                  Grayscale
                </span>
                <input
                  id="cv-grayscale-toggle"
                  type="checkbox"
                  checked={options.grayscale}
                  onChange={(e) => onOptionsChange({ ...options, grayscale: e.target.checked })}
                  disabled={isProcessing}
                />
              </label>
            </div>

            <div className="control-box">
              <label className="toggle-row" htmlFor="cv-upscale-toggle">
                <span className="control-label" style={{ marginBottom: 0 }}>
                  Auto-upscale
                </span>
                <input
                  id="cv-upscale-toggle"
                  type="checkbox"
                  checked={options.autoUpscale !== false}
                  onChange={(e) => onOptionsChange({ ...options, autoUpscale: e.target.checked })}
                  disabled={isProcessing}
                />
              </label>
            </div>

            <div className="control-box">
              <label className="toggle-row" htmlFor="cv-denoise-toggle">
                <span className="control-label" style={{ marginBottom: 0 }}>
                  Denoise
                </span>
                <input
                  id="cv-denoise-toggle"
                  type="checkbox"
                  checked={Boolean(options.denoise)}
                  onChange={(e) => onOptionsChange({ ...options, denoise: e.target.checked })}
                  disabled={isProcessing}
                />
              </label>
            </div>

            <div className="control-box">
              <div className="control-label">
                <span>Contrast</span>
                <span>{Math.round(options.contrast * 100)}%</span>
              </div>
              <input
                type="range"
                className="range-input"
                min="0.8"
                max="2.0"
                step="0.05"
                value={options.contrast}
                onChange={(e) =>
                  onOptionsChange({ ...options, contrast: parseFloat(e.target.value) })
                }
                disabled={isProcessing}
              />
            </div>
          </div>

          {(engineMode === 'tesseract' || engineMode === 'both') && (
            <div className="field-group" style={{ marginTop: 10 }}>
              <label className="field-label" htmlFor="psm-select">
                Page Mode
              </label>
              <select
                id="psm-select"
                className="select"
                value={options.psm ?? '11'}
                onChange={(e) =>
                  onOptionsChange({ ...options, psm: e.target.value as TesseractPsm })
                }
                disabled={isProcessing}
              >
                <option value="11">Sparse Text (Cards with photos/icons)</option>
                <option value="3">Fully Automatic</option>
                <option value="6">Single Text Block</option>
              </select>
            </div>
          )}

          <button
            type="button"
            className="btn btn-outline btn-block btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => {
              setIsCropMode(false);
              onRunOcr(false);
            }}
            disabled={isProcessing}
          >
            Scan Original Without Enhancements
          </button>
        </div>
      )}

      {/* Compact OCR Engine Selector */}
      <div style={{ marginTop: 14 }}>
        <div className="engine-selector" role="radiogroup" aria-label="OCR Engine">
          {(
            [
              { value: 'tesseract', label: 'Tesseract.js', sub: 'Fast' },
              { value: 'paddle', label: 'PaddleOCR', sub: 'WASM' },
              { value: 'both', label: 'Both', sub: 'Compare' },
            ] as Array<{ value: OcrEngineMode; label: string; sub: string }>
          ).map((item) => (
            <label
              key={item.value}
              className={`engine-option ${engineMode === item.value ? 'active' : ''}`}
            >
              <input
                type="radio"
                name="ocr-engine-mode"
                value={item.value}
                checked={engineMode === item.value}
                onChange={() => onEngineModeChange(item.value)}
                disabled={isProcessing}
              />
              <span>{item.label}</span>
              <small>{item.sub}</small>
            </label>
          ))}
        </div>
      </div>

      <button
        type="button"
        className="btn btn-primary btn-block"
        onClick={() => {
          setIsCropMode(false);
          onRunOcr(true);
        }}
        disabled={isProcessing}
      >
        {isProcessing ? (
          <>
            <span className="spinner" aria-hidden="true" />
            <span>Scanning…</span>
          </>
        ) : (
          <span>{primaryBtnLabel}</span>
        )}
      </button>
    </div>
  );
}
