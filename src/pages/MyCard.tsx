import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { DigitalCardPreview } from '../components/DigitalCardPreview.tsx';
import {
  compressForStorage,
  fileToDataUrl,
  validateImageFile,
} from '../services/imageProcessing.ts';
import {
  copyTextToClipboard,
  DEFAULT_INTRO_MESSAGE,
  deleteMyCard,
  downloadMyCardPng,
  downloadMyCardVCard,
  emptyMyCard,
  formatPlainCardText,
  hasMyCardDetails,
  saveMyCard,
  shareMyCardImage,
  shareMyCardText,
  shareMyCardVCard,
} from '../services/myCardService.ts';
import type { MyCardProfile } from '../types/contact.ts';

interface MyCardProps {
  profile: MyCardProfile | null;
  /** Set when user navigated here from a contact to create My Card before WhatsApp exchange. */
  pendingRecipientName?: string | null;
  onProfileSaved: (saved: MyCardProfile) => void;
  onProfileDeleted: () => void;
  onCancelPendingReturn?: () => void;
  onNotify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

export function MyCard({
  profile,
  pendingRecipientName,
  onProfileSaved,
  onProfileDeleted,
  onCancelPendingReturn,
  onNotify,
}: MyCardProps) {
  const [draft, setDraft] = useState<MyCardProfile>(() => profile ?? emptyMyCard());
  const [isBusy, setIsBusy] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const hasDetails = hasMyCardDetails(draft);

  const setField = <K extends keyof MyCardProfile>(key: K, value: MyCardProfile[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      onNotify(validationError, 'error');
      return;
    }

    try {
      const rawUrl = await fileToDataUrl(file);
      // Compress gently so it fits comfortably inside localStorage
      const compressed = await compressForStorage(rawUrl, 520, 0.78);
      setField('cardImageDataUrl', compressed);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load image.', 'error');
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasMyCardDetails(draft)) {
      onNotify('Enter at least your name, company, mobile number, or email.', 'warning');
      return;
    }
    try {
      const saved = saveMyCard(draft);
      setDraft(saved);
      onProfileSaved(saved);
      if (!pendingRecipientName) {
        onNotify('Your visiting card is saved locally.', 'success');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save My Card.', 'error');
    }
  };

  const handleDelete = () => {
    const ok = window.confirm('Delete your saved My Card details? This cannot be undone.');
    if (!ok) return;
    deleteMyCard();
    setDraft(emptyMyCard());
    onProfileDeleted();
    onNotify('My Card deleted.', 'info');
  };

  const withBusy = async (fn: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await fn();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Action failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div>
      {pendingRecipientName && (
        <div className="status-banner info">
          <div>
            Save your visiting card below and we&apos;ll take you right back to send it to{' '}
            <strong>{pendingRecipientName}</strong> on WhatsApp.
          </div>
          {onCancelPendingReturn && (
            <button
              type="button"
              className="banner-close"
              onClick={onCancelPendingReturn}
              aria-label="Cancel return"
            >
              ×
            </button>
          )}
        </div>
      )}

      {/* Live Digital Visiting Card Preview */}
      <section className="card">
        <div className="section-header">
          <h1 className="card-title" style={{ margin: 0 }}>
            My Card
          </h1>
          {hasDetails && (
            <div className="btn-row" style={{ gap: 6 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={isBusy}
                onClick={() =>
                  void withBusy(async () => {
                    await downloadMyCardPng(draft);
                    onNotify('Digital card downloaded as PNG.', 'success');
                  })
                }
              >
                PNG
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={isBusy}
                onClick={() => {
                  downloadMyCardVCard(draft);
                  onNotify('Contact downloaded as VCF.', 'success');
                }}
              >
                VCF
              </button>
            </div>
          )}
        </div>

        <DigitalCardPreview profile={draft} />

        {hasDetails && (
          <div className="share-grid" style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={isBusy}
              onClick={() =>
                void withBusy(async () => {
                  const res = await shareMyCardText(formatPlainCardText(draft));
                  onNotify(res === 'copied' ? 'Card details copied!' : 'Shared card text.', 'success');
                })
              }
            >
              Share Text
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={isBusy}
              onClick={() =>
                void withBusy(async () => {
                  const res = await shareMyCardImage(draft);
                  onNotify(
                    res === 'downloaded'
                      ? 'PNG downloaded (native file share unavailable here).'
                      : 'Card image shared.',
                    'success',
                  );
                })
              }
            >
              Share Image
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={isBusy}
              onClick={() =>
                void withBusy(async () => {
                  const res = await shareMyCardVCard(draft);
                  onNotify(
                    res === 'downloaded'
                      ? 'VCF downloaded (native file share unavailable here).'
                      : 'VCF contact shared.',
                    'success',
                  );
                })
              }
            >
              Share VCF
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={isBusy}
              onClick={() =>
                void withBusy(async () => {
                  await copyTextToClipboard(formatPlainCardText(draft));
                  onNotify('Contact details copied to clipboard.', 'success');
                })
              }
            >
              Copy Details
            </button>
          </div>
        )}
      </section>

      {/* Editable My Card Form */}
      <form className="card" onSubmit={handleSubmit}>
        <h2 className="card-title">Your Details</h2>
        <p className="card-subtitle">
          Saved only on your device. Empty fields stay hidden on your card and WhatsApp message.
        </p>

        <div className="form-grid two-col">
          <div className="field-group">
            <label className="field-label" htmlFor="mc-name">
              Full Name
            </label>
            <input
              id="mc-name"
              type="text"
              className="input"
              value={draft.fullName}
              onChange={(e) => setField('fullName', e.target.value)}
              placeholder="Charan E J"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="mc-designation">
              Designation
            </label>
            <input
              id="mc-designation"
              type="text"
              className="input"
              value={draft.designation}
              onChange={(e) => setField('designation', e.target.value)}
              placeholder="Software Developer"
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="mc-company">
              Company Name
            </label>
            <input
              id="mc-company"
              type="text"
              className="input"
              value={draft.company}
              onChange={(e) => setField('company', e.target.value)}
              placeholder="ABC Technologies"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="mc-mobile">
              Mobile Number
            </label>
            <input
              id="mc-mobile"
              type="tel"
              className="input"
              value={draft.mobile}
              onChange={(e) => setField('mobile', e.target.value)}
              placeholder="+91 98765 43210"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="mc-email">
              Email Address
            </label>
            <input
              id="mc-email"
              type="email"
              className="input"
              value={draft.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="charan@example.com"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="mc-website">
              Website
            </label>
            <input
              id="mc-website"
              type="text"
              className="input"
              value={draft.website}
              onChange={(e) => setField('website', e.target.value)}
              placeholder="www.example.com"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="mc-linkedin">
              LinkedIn Profile
            </label>
            <input
              id="mc-linkedin"
              type="text"
              className="input"
              value={draft.linkedin}
              onChange={(e) => setField('linkedin', e.target.value)}
              placeholder="linkedin.com/in/example"
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="mc-address">
              Business Address
            </label>
            <input
              id="mc-address"
              type="text"
              className="input"
              value={draft.address}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="Bengaluru, India"
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="mc-intro">
              Personal Introduction Message
            </label>
            <textarea
              id="mc-intro"
              className="textarea"
              value={draft.introMessage}
              onChange={(e) => setField('introMessage', e.target.value)}
              placeholder={DEFAULT_INTRO_MESSAGE}
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <span className="field-label">Visiting Card Image / Photo (optional)</span>
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="visually-hidden"
              onChange={(e) => void handleImageUpload(e)}
            />
            <div className="btn-row" style={{ alignItems: 'center' }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => imageInputRef.current?.click()}
              >
                {draft.cardImageDataUrl ? 'Change Image' : 'Upload Image'}
              </button>
              {draft.cardImageDataUrl && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => setField('cardImageDataUrl', '')}
                >
                  Remove Image
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="btn-row" style={{ marginTop: 18 }}>
          <button type="submit" className="btn btn-primary" style={{ flex: 1 }}>
            {pendingRecipientName ? 'Save & Continue to WhatsApp' : 'Save My Card'}
          </button>
          {profile && (
            <button type="button" className="btn btn-danger" onClick={handleDelete}>
              Delete
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
