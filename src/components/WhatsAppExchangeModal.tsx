import { useMemo, useState } from 'react';
import {
  buildWhatsAppUrl,
  copyTextToClipboard,
  formatPlainCardText,
  generateWhatsAppCardMessage,
  normalizeWhatsAppNumber,
  shareMyCardImage,
  shareMyCardText,
  shareMyCardVCard,
} from '../services/myCardService.ts';
import type { Contact, MyCardProfile } from '../types/contact.ts';

interface WhatsAppExchangeModalProps {
  recipient: Contact;
  myCard: MyCardProfile | null;
  onClose: () => void;
  onCreateMyCard: () => void;
  onNotify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

/**
 * Two-Way Business Card Exchange modal via WhatsApp Click-to-Chat (`wa.me`).
 * - Prompts user to create My Card if not saved yet.
 * - Lets user review/edit recipient phone and the generated introduction message.
 * - Provides native Web Share API buttons for sending Image / VCF files.
 */
export function WhatsAppExchangeModal({
  recipient,
  myCard,
  onClose,
  onCreateMyCard,
  onNotify,
}: WhatsAppExchangeModalProps) {
  const initialPhone = recipient.mobile || recipient.officePhone || '';
  const [recipientPhone, setRecipientPhone] = useState(initialPhone);
  const [message, setMessage] = useState(() =>
    myCard ? generateWhatsAppCardMessage(recipient.name, myCard) : '',
  );
  const [isSharing, setIsSharing] = useState(false);

  const normalizedPhone = useMemo(
    () => normalizeWhatsAppNumber(recipientPhone),
    [recipientPhone],
  );
  const waUrl = useMemo(
    () => buildWhatsAppUrl(recipientPhone, message),
    [recipientPhone, message],
  );

  // Strictly use the person's name — never substitute company/organization name.
  const recipientPersonName = recipient.name.trim();

  // If My Card is not set up yet, guide user straight there
  if (!myCard) {
    return (
      <div
        className="modal-backdrop"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wa-empty-title"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="modal-panel">
          <div className="modal-header">
            <h2 id="wa-empty-title" className="modal-title">
              Set Up My Card First
            </h2>
            <button type="button" className="banner-close" onClick={onClose} aria-label="Close">
              ×
            </button>
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Add your own visiting card details once so CardVault can prepare your WhatsApp message
            {recipientPersonName ? (
              <>
                {' '}
                for <strong>{recipientPersonName}</strong>
              </>
            ) : null}{' '}
            automatically.
          </p>
          <div className="btn-stack">
            <button type="button" className="btn btn-primary btn-block" onClick={onCreateMyCard}>
              Create My Card
            </button>
            <button type="button" className="btn btn-outline btn-block" onClick={onClose}>
              Cancel
            </button>
          </div>
        </div>
      </div>
    );
  }

  const withSharing = async (fn: () => Promise<void>) => {
    setIsSharing(true);
    try {
      await fn();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sharing failed.', 'error');
    } finally {
      setIsSharing(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wa-exchange-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="wa-exchange-title" className="modal-title">
              Send My Card on WhatsApp
            </h2>
            {recipientPersonName && (
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                To: <strong>{recipientPersonName}</strong>
              </p>
            )}
          </div>
          <button type="button" className="banner-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        {/* Recipient phone validation */}
        <div className="field-group" style={{ marginBottom: 12 }}>
          <label className="field-label" htmlFor="wa-recipient-phone">
            <span>Recipient WhatsApp Number</span>
            {normalizedPhone && (
              <span className="muted small" style={{ fontWeight: 500 }}>
                +{normalizedPhone}
              </span>
            )}
          </label>
          <input
            id="wa-recipient-phone"
            type="tel"
            className={`input ${recipientPhone && !normalizedPhone ? 'invalid' : ''}`}
            value={recipientPhone}
            onChange={(e) => setRecipientPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
          {!normalizedPhone && (
            <span className="field-error">
              {recipientPhone.trim()
                ? 'Enter a valid phone number (include country code for non-Indian numbers).'
                : 'Add a mobile number to open WhatsApp directly, or use Share below.'}
            </span>
          )}
        </div>

        {/* Editable personalized WhatsApp message */}
        <div className="field-group" style={{ marginBottom: 12 }}>
          <div className="field-label">
            <label htmlFor="wa-message">Message Preview</label>
            <button
              type="button"
              className="btn-link"
              style={{ fontSize: '0.8rem', padding: 0 }}
              onClick={() => setMessage(generateWhatsAppCardMessage(recipient.name, myCard))}
            >
              Reset
            </button>
          </div>
          <textarea
            id="wa-message"
            className="textarea"
            style={{ minHeight: 220, lineHeight: 1.45 }}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        {/* Primary WhatsApp deep-link button */}
        <div className="btn-stack">
          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-block"
              style={{ textDecoration: 'none' }}
            >
              Open WhatsApp
            </a>
          ) : (
            <button type="button" className="btn btn-primary btn-block" disabled>
              Open WhatsApp
            </button>
          )}
        </div>

        <hr className="divider" />

        {/* File & Text Sharing via Web Share API */}
        <p className="muted small" style={{ margin: '0 0 8px' }}>
          Need to attach your card image or <code>.vcf</code> file? Use your phone&apos;s share menu:
        </p>
        <div className="share-grid">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={isSharing}
            onClick={() =>
              void withSharing(async () => {
                const res = await shareMyCardText(message);
                onNotify(res === 'copied' ? 'Message copied!' : 'Shared message.', 'success');
              })
            }
          >
            Share Text
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={isSharing}
            onClick={() =>
              void withSharing(async () => {
                const res = await shareMyCardImage(myCard);
                onNotify(
                  res === 'downloaded'
                    ? 'Card PNG downloaded (attach it in WhatsApp).'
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
            disabled={isSharing}
            onClick={() =>
              void withSharing(async () => {
                const res = await shareMyCardVCard(myCard);
                onNotify(
                  res === 'downloaded'
                    ? 'VCF downloaded (attach it in WhatsApp).'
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
            disabled={isSharing}
            onClick={() =>
              void withSharing(async () => {
                await copyTextToClipboard(formatPlainCardText(myCard));
                onNotify('My Card details copied!', 'success');
              })
            }
          >
            Copy Details
          </button>
        </div>

        <button
          type="button"
          className="btn btn-outline btn-block btn-sm"
          style={{ marginTop: 12 }}
          onClick={onClose}
        >
          Done
        </button>
      </div>
    </div>
  );
}
