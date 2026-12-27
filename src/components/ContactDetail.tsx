import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { getCardImage } from '../services/databaseService.ts';
import {
  downloadVCard,
  safeExternalUrl,
  safeLinkedInHref,
  safeMailtoHref,
  safeMapsHref,
  safeTelHref,
  safeWhatsAppHref,
} from '../services/exportService.ts';
import { fileToDataUrl, validateImageFile } from '../services/imageProcessing.ts';
import { getSignedImageUrl } from '../services/imageStorageService.ts';
import type { Contact } from '../types/contact.ts';

interface ContactDetailProps {
  contact: Contact;
  /** True when user is signed into Supabase cloud storage (enables image replacement). */
  canReplaceImages?: boolean;
  onReplaceImage?: (contact: Contact, side: 'front' | 'back', dataUrl: string) => Promise<void>;
  onClose: () => void;
  onEdit: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
  onSendMyCard: (contact: Contact) => void;
}

/**
 * Contact details view:
 * - Lazy-loads private visiting card images via temporary signed URLs (Supabase)
 *   or falls back to local IndexedDB images.
 * - Supports enlarging images in a clean lightbox and replacing front/back images.
 * - Keeps empty fields hidden and preserves all quick actions.
 */
export function ContactDetail({
  contact,
  canReplaceImages = false,
  onReplaceImage,
  onClose,
  onEdit,
  onDelete,
  onSendMyCard,
}: ContactDetailProps) {
  const [frontUrl, setFrontUrl] = useState<string | null>(null);
  const [backUrl, setBackUrl] = useState<string | null>(null);
  const [imagesLoading, setImagesLoading] = useState(false);
  const [enlargedUrl, setEnlargedUrl] = useState<string | null>(null);
  const [replacingSide, setReplacingSide] = useState<'front' | 'back' | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);

  const frontInputRef = useRef<HTMLInputElement>(null);
  const backInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setFrontUrl(null);
    setBackUrl(null);
    setImageError(null);

    const loadImages = async () => {
      const hasCloudPaths = Boolean(contact.frontImagePath || contact.backImagePath);
      if (hasCloudPaths) {
        setImagesLoading(true);
        try {
          const [f, b] = await Promise.all([
            contact.frontImagePath ? getSignedImageUrl(contact.frontImagePath) : Promise.resolve(null),
            contact.backImagePath ? getSignedImageUrl(contact.backImagePath) : Promise.resolve(null),
          ]);
          if (!cancelled) {
            setFrontUrl(f);
            setBackUrl(b);
          }
        } catch (err) {
          if (!cancelled) {
            setImageError(err instanceof Error ? err.message : 'Could not load card images.');
          }
        } finally {
          if (!cancelled) setImagesLoading(false);
        }
        return;
      }

      // Fallback for locally stored IndexedDB images
      try {
        const localRec = await getCardImage(contact.id);
        if (!cancelled && localRec) {
          setFrontUrl(localRec.frontDataUrl);
          setBackUrl(localRec.backDataUrl ?? null);
        }
      } catch {
        // Ignore if not present locally
      }
    };

    void loadImages();
    return () => {
      cancelled = true;
    };
  }, [contact.id, contact.frontImagePath, contact.backImagePath]);

  const handleReplacePick = async (
    side: 'front' | 'back',
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onReplaceImage) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setImageError(validationError);
      return;
    }

    setReplacingSide(side);
    setImageError(null);
    try {
      const dataUrl = await fileToDataUrl(file);
      await onReplaceImage(contact, side, dataUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : `Could not replace ${side} image.`);
    } finally {
      setReplacingSide(null);
    }
  };

  const primaryPhone = contact.mobile || contact.officePhone;
  const telHref = safeTelHref(primaryPhone);
  const waHref = safeWhatsAppHref(contact.mobile || contact.officePhone);
  const mailHref = safeMailtoHref(contact.email);
  const mapsHref = safeMapsHref(contact.address, contact.pinCode);
  const webHref = safeExternalUrl(contact.website);
  const linkedInDirect = contact.linkedin ? safeExternalUrl(contact.linkedin) : null;
  const linkedInHref = linkedInDirect ?? safeLinkedInHref(contact.name, contact.company);

  const displayTitle =
    contact.name.trim() ||
    contact.company.trim() ||
    contact.mobile.trim() ||
    contact.officePhone.trim() ||
    contact.email.trim() ||
    'Contact';
  const subtitle = [
    contact.designation.trim(),
    contact.company.trim() !== displayTitle ? contact.company.trim() : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="modal-panel">
          <div className="modal-header">
            <div>
              <h2 id="detail-title" className="modal-title">
                {displayTitle}
              </h2>
              {subtitle && (
                <p className="muted" style={{ margin: '2px 0 0' }}>
                  {subtitle}
                </p>
              )}
              {contact.eventTag && (
                <div style={{ marginTop: 6 }}>
                  <span className="tag-pill">{contact.eventTag}</span>
                </div>
              )}
            </div>
            <button type="button" className="banner-close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>

          {/* Primary Two-Way Exchange Actions */}
          <div className="btn-row" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flex: 1 }}
              onClick={() => onSendMyCard(contact)}
            >
              Send My Visiting Card
            </button>
            {waHref && (
              <a
                className="btn btn-outline btn-sm"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                style={{ textDecoration: 'none' }}
              >
                WhatsApp Chat
              </a>
            )}
          </div>

          {/* Quick Actions */}
          <div className="actions-grid">
            {telHref && (
              <a className="action-tile" href={telHref}>
                <span>Call</span>
              </a>
            )}
            {mailHref && (
              <a className="action-tile" href={mailHref}>
                <span>Email</span>
              </a>
            )}
            {mapsHref && (
              <a className="action-tile" href={mapsHref} target="_blank" rel="noopener noreferrer">
                <span>Maps</span>
              </a>
            )}
            {webHref && (
              <a className="action-tile" href={webHref} target="_blank" rel="noopener noreferrer">
                <span>Website</span>
              </a>
            )}
            {linkedInHref && (
              <a className="action-tile" href={linkedInHref} target="_blank" rel="noopener noreferrer">
                <span>LinkedIn</span>
              </a>
            )}
            <button
              type="button"
              className="action-tile"
              onClick={() => downloadVCard(contact)}
            >
              <span>Save to Phone</span>
            </button>
          </div>

          {/* Details (empty rows hidden automatically) */}
          <div className="detail-list">
            {contact.industry && (
              <div className="detail-row">
                <span className="detail-key">Industry</span>
                <span className="detail-val">{contact.industry}</span>
              </div>
            )}
            {contact.mobile && (
              <div className="detail-row">
                <span className="detail-key">Mobile</span>
                <span className="detail-val">{contact.mobile}</span>
              </div>
            )}
            {contact.officePhone && (
              <div className="detail-row">
                <span className="detail-key">Office</span>
                <span className="detail-val">{contact.officePhone}</span>
              </div>
            )}
            {contact.email && (
              <div className="detail-row">
                <span className="detail-key">Email</span>
                <span className="detail-val">{contact.email}</span>
              </div>
            )}
            {contact.website && (
              <div className="detail-row">
                <span className="detail-key">Website</span>
                <span className="detail-val">{contact.website}</span>
              </div>
            )}
            {contact.linkedin && (
              <div className="detail-row">
                <span className="detail-key">LinkedIn</span>
                <span className="detail-val">{contact.linkedin}</span>
              </div>
            )}
            {contact.socialLinks && (
              <div className="detail-row">
                <span className="detail-key">Social</span>
                <span className="detail-val">{contact.socialLinks}</span>
              </div>
            )}
            {(contact.address || contact.pinCode) && (
              <div className="detail-row">
                <span className="detail-key">Address</span>
                <span className="detail-val">
                  {[contact.address, contact.pinCode].filter(Boolean).join(' - ')}
                </span>
              </div>
            )}
            {contact.followUpDate && (
              <div className="detail-row">
                <span className="detail-key">Follow-up</span>
                <span className="detail-val">{contact.followUpDate}</span>
              </div>
            )}
            {contact.notes && (
              <div className="detail-row">
                <span className="detail-key">Notes</span>
                <span className="detail-val">{contact.notes}</span>
              </div>
            )}
            <div className="detail-row">
              <span className="detail-key">Saved</span>
              <span className="detail-val muted small">
                {new Date(contact.createdAt).toLocaleString('en-IN')}
              </span>
            </div>
          </div>

          {/* Visiting Card Images (lazy-loaded + tap to enlarge + replace) */}
          {(imagesLoading || frontUrl || backUrl || canReplaceImages || imageError) && (
            <div style={{ marginTop: 12 }}>
              {imageError && (
                <div className="status-banner error" style={{ marginBottom: 8 }}>
                  <span>{imageError}</span>
                </div>
              )}

              {imagesLoading && (
                <p className="muted small" style={{ margin: '0 0 8px' }}>
                  Loading card image(s)…
                </p>
              )}

              {frontUrl && (
                <div style={{ marginBottom: 8 }}>
                  <p className="muted small" style={{ margin: '0 0 4px' }}>
                    Front card (tap to enlarge)
                  </p>
                  <img
                    src={frontUrl}
                    alt="Front visiting card"
                    className="review-thumb zoomable-thumb"
                    onClick={() => setEnlargedUrl(frontUrl)}
                  />
                </div>
              )}

              {backUrl && (
                <div style={{ marginBottom: 8 }}>
                  <p className="muted small" style={{ margin: '0 0 4px' }}>
                    Back card (tap to enlarge)
                  </p>
                  <img
                    src={backUrl}
                    alt="Back visiting card"
                    className="review-thumb zoomable-thumb"
                    onClick={() => setEnlargedUrl(backUrl)}
                  />
                </div>
              )}

              {canReplaceImages && onReplaceImage && (
                <>
                  <input
                    ref={frontInputRef}
                    type="file"
                    accept="image/*"
                    className="visually-hidden"
                    onChange={(e) => void handleReplacePick('front', e)}
                  />
                  <input
                    ref={backInputRef}
                    type="file"
                    accept="image/*"
                    className="visually-hidden"
                    onChange={(e) => void handleReplacePick('back', e)}
                  />
                  <div className="btn-row" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={replacingSide !== null}
                      onClick={() => frontInputRef.current?.click()}
                    >
                      {replacingSide === 'front'
                        ? 'Uploading…'
                        : frontUrl
                          ? 'Replace Front'
                          : 'Add Front Image'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={replacingSide !== null}
                      onClick={() => backInputRef.current?.click()}
                    >
                      {replacingSide === 'back'
                        ? 'Uploading…'
                        : backUrl
                          ? 'Replace Back'
                          : 'Add Back Image'}
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="btn-row" style={{ marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              style={{ flex: 1 }}
              onClick={() => downloadVCard(contact)}
            >
              Download .vcf
            </button>
            <button type="button" className="btn btn-outline" onClick={() => onEdit(contact)}>
              Edit
            </button>
            <button type="button" className="btn btn-danger" onClick={() => onDelete(contact)}>
              Delete
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {enlargedUrl && (
        <div
          className="modal-backdrop lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Enlarged visiting card"
          onClick={() => setEnlargedUrl(null)}
        >
          <button
            type="button"
            className="lightbox-close"
            onClick={() => setEnlargedUrl(null)}
            aria-label="Close image"
          >
            ×
          </button>
          <img
            src={enlargedUrl}
            alt="Enlarged visiting card"
            className="lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </>
  );
}
