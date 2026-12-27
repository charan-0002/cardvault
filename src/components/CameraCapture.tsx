import { useRef, type ChangeEvent } from 'react';
import { fileToDataUrl, validateImageFile } from '../services/imageProcessing.ts';

interface CameraCaptureProps {
  /** Label such as "Front" or "Back" when supporting two-sided cards. */
  sideLabel?: string;
  onImageSelected: (dataUrl: string, fileName: string) => void;
  onError: (message: string) => void;
  onManualEntry?: () => void;
  disabled?: boolean;
  compact?: boolean;
}

/**
 * Browser-native camera & gallery picker.
 * Uses `<input type="file" accept="image/*" capture="environment" />` so no
 * WebRTC streaming complexity or external camera libraries are required.
 * Images stay strictly inside local browser memory.
 */
export function CameraCapture({
  sideLabel,
  onImageSelected,
  onError,
  onManualEntry,
  disabled = false,
  compact = false,
}: CameraCaptureProps) {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    // Reset input so selecting the same file twice still triggers onChange
    event.target.value = '';
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      onError(validationError);
      return;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      onImageSelected(dataUrl, file.name);
    } catch (err) {
      onError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected photo. Please check camera/file permissions and try again.',
      );
    }
  };

  return (
    <div className={compact ? 'btn-row' : 'btn-stack'}>
      {/* Rear camera input */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        onChange={handleFileChange}
        disabled={disabled}
      />

      {/* Gallery / file picker input */}
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="visually-hidden"
        onChange={handleFileChange}
        disabled={disabled}
      />

      <button
        type="button"
        className={`btn btn-primary ${compact ? 'btn-sm' : 'btn-block'}`}
        onClick={() => cameraInputRef.current?.click()}
        disabled={disabled}
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <circle cx="12" cy="13" r="4" />
        </svg>
        <span>{sideLabel ? `Take ${sideLabel} Photo` : 'Take Photo'}</span>
      </button>

      <button
        type="button"
        className={`btn btn-secondary ${compact ? 'btn-sm' : 'btn-block'}`}
        onClick={() => galleryInputRef.current?.click()}
        disabled={disabled}
      >
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <path d="m21 15-5-5L5 21" />
        </svg>
        <span>{sideLabel ? `Upload ${sideLabel} Image` : 'Upload Image'}</span>
      </button>

      {onManualEntry && (
        <button
          type="button"
          className={`btn btn-outline ${compact ? 'btn-sm' : 'btn-block'}`}
          onClick={onManualEntry}
          disabled={disabled}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          <span>Enter Manually</span>
        </button>
      )}
    </div>
  );
}
