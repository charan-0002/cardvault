import { formatDuplicateReason } from '../services/duplicateService.ts';
import type { DuplicateMatch } from '../types/contact.ts';

interface DuplicateModalProps {
  matches: DuplicateMatch[];
  onUpdateExisting: (existingId: string) => void;
  onSaveSeparately: () => void;
  onCancel: () => void;
}

/**
 * Prevents accidentally saving the same person's business card twice.
 * Never overwrites an existing contact silently.
 */
export function DuplicateModal({
  matches,
  onUpdateExisting,
  onSaveSeparately,
  onCancel,
}: DuplicateModalProps) {
  if (matches.length === 0) return null;

  const primary = matches[0];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="dup-title">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <h2 id="dup-title" className="modal-title">
              Possible Duplicate Contact
            </h2>
            <p className="muted" style={{ margin: '4px 0 0' }}>
              Found {matches.length} matching saved {matches.length === 1 ? 'contact' : 'contacts'}.
              Choose how you would like to proceed.
            </p>
          </div>
          <button type="button" className="banner-close" onClick={onCancel} aria-label="Close">
            ×
          </button>
        </div>

        <div className="detail-list">
          {matches.map((m) => {
            const title =
              m.existing.name.trim() ||
              m.existing.company.trim() ||
              m.existing.mobile.trim() ||
              m.existing.officePhone.trim() ||
              m.existing.email.trim() ||
              'Contact';
            const subtitle = [
              m.existing.designation.trim(),
              m.existing.company.trim() !== title ? m.existing.company.trim() : '',
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <div key={m.existing.id} className="contact-card">
                <div className="contact-card-top">
                  <div>
                    <p className="contact-name">{title}</p>
                    {subtitle && <p className="contact-sub">{subtitle}</p>}
                  </div>
                  <span className="tag-pill">{formatDuplicateReason(m.reasons)}</span>
                </div>
                {(m.existing.mobile || m.existing.email) && (
                  <div className="contact-meta">
                    {m.existing.mobile && <span>{m.existing.mobile}</span>}
                    {m.existing.email && <span>{m.existing.email}</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <div className="btn-stack" style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => onUpdateExisting(primary.existing.id)}
          >
            Update Existing Contact
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-block"
            onClick={onSaveSeparately}
          >
            Save Separately
          </button>
          <button
            type="button"
            className="btn btn-outline btn-block"
            onClick={onCancel}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
