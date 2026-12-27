import { useMemo, useState, type FormEvent } from 'react';
import { buildLlmPrompt, classifyWithLlm } from '../services/llmService.ts';
import type {
  ConfidenceLevel,
  ContactDraft,
  FieldKey,
  LlmClassificationResult,
  LlmSettings,
  OcrResult,
} from '../types/contact.ts';

interface ContactFormProps {
  initialDraft: ContactDraft;
  confidence?: Record<FieldKey, ConfidenceLevel>;
  warnings?: string[];
  unmatchedLines?: string[];
  llmCandidateLines?: string[];
  llmSettings?: LlmSettings;
  ocrResult?: OcrResult | null;
  frontImageUrl?: string | null;
  backImageUrl?: string | null;
  submitLabel?: string;
  onSubmit: (draft: ContactDraft) => void;
  onRescan?: () => void;
  onRetake?: () => void;
  onCancel: () => void;
  onLogTestResult?: (payload: {
    cardLabel: string;
    incorrectFields: FieldKey[];
    manualCorrections: number;
    notes: string;
  }) => Promise<void>;
}

function validateDraft(draft: ContactDraft): Partial<Record<keyof ContactDraft, string>> {
  const errors: Partial<Record<keyof ContactDraft, string>> = {};

  if (!draft.name.trim() && !draft.company.trim() && !draft.mobile.trim() && !draft.email.trim()) {
    errors.name = 'Enter at least a name, company, phone number, or email.';
  }

  if (draft.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }

  if (draft.mobile.trim()) {
    const digits = draft.mobile.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      errors.mobile = 'Phone number should contain 7 to 15 digits.';
    }
  }

  if (draft.officePhone.trim()) {
    const digits = draft.officePhone.replace(/\D/g, '');
    if (digits.length < 7 || digits.length > 15) {
      errors.officePhone = 'Office phone should contain 7 to 15 digits.';
    }
  }

  if (draft.pinCode.trim() && !/^[1-9]\d{5}$/.test(draft.pinCode.trim())) {
    errors.pinCode = 'Indian PIN code should be 6 digits (cannot start with 0).';
  }

  return errors;
}

export function ContactForm({
  initialDraft,
  confidence,
  warnings = [],
  unmatchedLines = [],
  llmCandidateLines = [],
  llmSettings,
  ocrResult,
  frontImageUrl,
  backImageUrl,
  submitLabel = 'Save Contact',
  onSubmit,
  onRescan,
  onRetake,
  onCancel,
}: ContactFormProps) {
  const [draft, setDraft] = useState<ContactDraft>(initialDraft);
  const [touched, setTouched] = useState(false);
  const [showScannedText, setShowScannedText] = useState(false);
  const [showUnmodifiedRaw, setShowUnmodifiedRaw] = useState(false);

  // Optional selective LLM preview & confirmation modal
  const [showAiModal, setShowAiModal] = useState(false);
  const [isAiRunning, setIsAiRunning] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuggestion, setAiSuggestion] = useState<LlmClassificationResult | null>(null);

  const errors = useMemo(() => validateDraft(draft), [draft]);

  const setField = <K extends keyof ContactDraft>(key: K, value: ContactDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const isUncertain = (key: FieldKey): boolean => {
    const level = confidence?.[key];
    return level === 'low' || level === 'medium';
  };

  // Only show a badge when the user genuinely needs to double-check a value
  const renderCheckBadge = (key: FieldKey) => {
    const level = confidence?.[key];
    if (level === 'low' || level === 'medium') {
      return <span className="field-badge uncertain">Check</span>;
    }
    return null;
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length > 0) return;

    onSubmit({
      name: draft.name.trim(),
      designation: draft.designation.trim(),
      company: draft.company.trim(),
      industry: (draft.industry ?? '').trim(),
      mobile: draft.mobile.trim(),
      officePhone: draft.officePhone.trim(),
      email: draft.email.trim(),
      website: draft.website.trim(),
      linkedin: (draft.linkedin ?? '').trim(),
      socialLinks: (draft.socialLinks ?? '').trim(),
      address: draft.address.trim(),
      pinCode: draft.pinCode.trim(),
      notes: draft.notes.trim(),
      eventTag: draft.eventTag.trim(),
      followUpDate: (draft.followUpDate ?? '').trim() || undefined,
      rawOcrText: ocrResult?.rawText ?? draft.rawOcrText,
      ocrEngine: ocrResult?.engine ?? draft.ocrEngine,
    });
  };

  const handleOpenAiPreview = () => {
    setAiError(null);
    setAiSuggestion(null);
    setShowAiModal(true);
  };

  const handleConfirmSendToAi = async () => {
    if (!llmSettings) return;
    setIsAiRunning(true);
    setAiError(null);
    try {
      const res = await classifyWithLlm(llmCandidateLines, llmSettings);
      setAiSuggestion(res.result);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI classification failed.');
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleApplyAiSuggestion = () => {
    if (!aiSuggestion) return;
    setDraft((prev) => ({
      ...prev,
      name: aiSuggestion.name ?? prev.name,
      company: aiSuggestion.company ?? prev.company,
      designation: aiSuggestion.designation ?? prev.designation,
      industry: aiSuggestion.industry ?? (prev.industry ?? ''),
    }));
    setShowAiModal(false);
  };

  const showAiButton = Boolean(ocrResult && llmCandidateLines.length > 0 && llmSettings?.enabled);

  return (
    <form onSubmit={handleSubmit} noValidate>
      {(frontImageUrl || backImageUrl) && (
        <div className="card" style={{ padding: 12 }}>
          {frontImageUrl && (
            <img
              src={frontImageUrl}
              alt="Front of scanned card"
              className="review-thumb"
              style={{ marginBottom: backImageUrl ? 8 : 0 }}
            />
          )}
          {backImageUrl && (
            <img
              src={backImageUrl}
              alt="Back of scanned card"
              className="review-thumb"
              style={{ marginBottom: 0 }}
            />
          )}
        </div>
      )}

      {warnings.length > 0 && (
        <div className="status-banner warning">
          <div>
            <strong>Please check</strong>
            <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
              {warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="card">
        <div className="section-header">
          <h3 className="card-title" style={{ margin: 0 }}>
            Review Contact
          </h3>
          {showAiButton && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleOpenAiPreview}
            >
              Improve with AI
            </button>
          )}
        </div>

        <div className="form-grid two-col">
          <div className="field-group">
            <label className="field-label" htmlFor="cf-name">
              <span>Full Name</span>
              {renderCheckBadge('name')}
            </label>
            <input
              id="cf-name"
              type="text"
              className={`input ${isUncertain('name') ? 'uncertain' : ''} ${touched && errors.name ? 'invalid' : ''}`}
              value={draft.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="Juliana Silva"
            />
            {touched && errors.name && <span className="field-error">{errors.name}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-designation">
              <span>Designation</span>
              {renderCheckBadge('designation')}
            </label>
            <input
              id="cf-designation"
              type="text"
              className={`input ${isUncertain('designation') ? 'uncertain' : ''}`}
              value={draft.designation}
              onChange={(e) => setField('designation', e.target.value)}
              placeholder="Marketing Manager"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-company">
              <span>Company</span>
              {renderCheckBadge('company')}
            </label>
            <input
              id="cf-company"
              type="text"
              className={`input ${isUncertain('company') ? 'uncertain' : ''}`}
              value={draft.company}
              onChange={(e) => setField('company', e.target.value)}
              placeholder="LARANA, INC"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-industry">
              <span>Industry</span>
              {renderCheckBadge('industry')}
            </label>
            <input
              id="cf-industry"
              type="text"
              className={`input ${isUncertain('industry') ? 'uncertain' : ''}`}
              value={draft.industry ?? ''}
              onChange={(e) => setField('industry', e.target.value)}
              placeholder="Real Estate"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-mobile">
              <span>Mobile / Phone</span>
              {renderCheckBadge('mobile')}
            </label>
            <input
              id="cf-mobile"
              type="tel"
              className={`input ${isUncertain('mobile') ? 'uncertain' : ''} ${touched && errors.mobile ? 'invalid' : ''}`}
              value={draft.mobile}
              onChange={(e) => setField('mobile', e.target.value)}
              placeholder="+91 98765 43210"
            />
            {touched && errors.mobile && <span className="field-error">{errors.mobile}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-office">
              <span>Office Phone</span>
              {renderCheckBadge('officePhone')}
            </label>
            <input
              id="cf-office"
              type="tel"
              className={`input ${isUncertain('officePhone') ? 'uncertain' : ''} ${touched && errors.officePhone ? 'invalid' : ''}`}
              value={draft.officePhone}
              onChange={(e) => setField('officePhone', e.target.value)}
              placeholder="080-23456789"
            />
            {touched && errors.officePhone && (
              <span className="field-error">{errors.officePhone}</span>
            )}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-email">
              <span>Email</span>
              {renderCheckBadge('email')}
            </label>
            <input
              id="cf-email"
              type="email"
              className={`input ${isUncertain('email') ? 'uncertain' : ''} ${touched && errors.email ? 'invalid' : ''}`}
              value={draft.email}
              onChange={(e) => setField('email', e.target.value)}
              placeholder="hello@example.com"
            />
            {touched && errors.email && <span className="field-error">{errors.email}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-website">
              <span>Website</span>
              {renderCheckBadge('website')}
            </label>
            <input
              id="cf-website"
              type="text"
              className={`input ${isUncertain('website') ? 'uncertain' : ''}`}
              value={draft.website}
              onChange={(e) => setField('website', e.target.value)}
              placeholder="www.example.com"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-linkedin">
              <span>LinkedIn</span>
            </label>
            <input
              id="cf-linkedin"
              type="text"
              className="input"
              value={draft.linkedin ?? ''}
              onChange={(e) => setField('linkedin', e.target.value)}
              placeholder="linkedin.com/in/username"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-social">
              <span>Other Social Handles</span>
            </label>
            <input
              id="cf-social"
              type="text"
              className="input"
              value={draft.socialLinks ?? ''}
              onChange={(e) => setField('socialLinks', e.target.value)}
              placeholder="@handle"
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="cf-address">
              <span>Address</span>
              {renderCheckBadge('address')}
            </label>
            <textarea
              id="cf-address"
              className={`textarea ${isUncertain('address') ? 'uncertain' : ''}`}
              value={draft.address}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="Street, city, state"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-pin">
              <span>PIN Code</span>
            </label>
            <input
              id="cf-pin"
              type="text"
              inputMode="numeric"
              className={`input ${touched && errors.pinCode ? 'invalid' : ''}`}
              value={draft.pinCode}
              onChange={(e) => setField('pinCode', e.target.value)}
              placeholder="560066"
            />
            {touched && errors.pinCode && <span className="field-error">{errors.pinCode}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-event">
              <span>Event Tag</span>
            </label>
            <input
              id="cf-event"
              type="text"
              className="input"
              value={draft.eventTag}
              onChange={(e) => setField('eventTag', e.target.value)}
              placeholder="Optional"
            />
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="cf-followup">
              <span>Follow-up Date</span>
            </label>
            <input
              id="cf-followup"
              type="date"
              className="input"
              value={draft.followUpDate ?? ''}
              onChange={(e) => setField('followUpDate', e.target.value)}
            />
          </div>

          <div className="field-group" style={{ gridColumn: '1 / -1' }}>
            <label className="field-label" htmlFor="cf-notes">
              <span>Notes</span>
            </label>
            <textarea
              id="cf-notes"
              className="textarea"
              value={draft.notes}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder="Where you met, follow-up reminder, etc."
            />
          </div>
        </div>

        {/* Scanned text neatly tucked away until needed */}
        {ocrResult && (
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn-link"
              style={{ padding: 0, fontSize: '0.84rem' }}
              onClick={() => setShowScannedText((prev) => !prev)}
            >
              {showScannedText ? 'Hide scanned text' : 'View scanned text'}
            </button>

            {showScannedText && (
              <div style={{ marginTop: 8 }}>
                <div className="side-tabs" style={{ marginBottom: 8 }}>
                  <button
                    type="button"
                    className={`side-tab ${!showUnmodifiedRaw ? 'active' : ''}`}
                    onClick={() => setShowUnmodifiedRaw(false)}
                  >
                    Cleaned
                  </button>
                  <button
                    type="button"
                    className={`side-tab ${showUnmodifiedRaw ? 'active' : ''}`}
                    onClick={() => setShowUnmodifiedRaw(true)}
                  >
                    Raw
                  </button>
                </div>
                <div className="raw-ocr-box">
                  {(showUnmodifiedRaw ? ocrResult.rawText : ocrResult.text) || '(No text detected.)'}
                </div>
                {unmatchedLines.length > 0 && (
                  <p className="muted small" style={{ margin: '6px 0 0' }}>
                    Unmatched: {unmatchedLines.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        <div className="btn-stack" style={{ marginTop: 16 }}>
          <button type="submit" className="btn btn-primary btn-block">
            {submitLabel}
          </button>
          <div className="btn-row">
            {onRescan && (
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={onRescan}
              >
                Rescan
              </button>
            )}
            {onRetake && (
              <button
                type="button"
                className="btn btn-outline"
                style={{ flex: 1 }}
                onClick={onRetake}
              >
                Retake
              </button>
            )}
            <button
              type="button"
              className="btn btn-outline"
              style={{ flex: 1 }}
              onClick={onCancel}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>

      {/* Selective LLM Preview & Confirmation Modal */}
      {showAiModal && llmSettings && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="ai-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isAiRunning) setShowAiModal(false);
          }}
        >
          <div className="modal-panel">
            <div className="modal-header">
              <div>
                <h2 id="ai-modal-title" className="modal-title">
                  Preview Text Sent to AI
                </h2>
                <p className="muted small" style={{ margin: '4px 0 0' }}>
                  Only non-contact lines are sent — no photo, phone, email, or address.
                </p>
              </div>
              <button
                type="button"
                className="banner-close"
                onClick={() => setShowAiModal(false)}
                disabled={isAiRunning}
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <div className="raw-ocr-box" style={{ marginBottom: 12 }}>
              {buildLlmPrompt(llmCandidateLines)}
            </div>

            {aiError && (
              <div className="status-banner error">
                <span>{aiError}</span>
              </div>
            )}

            {aiSuggestion && (
              <div className="btn-stack" style={{ gap: 6, marginBottom: 12 }}>
                {(
                  [
                    ['name', 'Name', draft.name, aiSuggestion.name],
                    ['company', 'Company', draft.company, aiSuggestion.company],
                    ['designation', 'Designation', draft.designation, aiSuggestion.designation],
                    ['industry', 'Industry', draft.industry ?? '', aiSuggestion.industry],
                  ] as Array<[string, string, string, string | null]>
                ).map(([key, label, currentVal, suggested]) => (
                  <div key={key} className="ai-diff-row">
                    <strong>{label}</strong>
                    <span className="muted small" style={{ textAlign: 'right' }}>
                      {currentVal || '—'} → <strong>{suggested ?? '(keep)'}</strong>
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="btn-stack">
              {!aiSuggestion ? (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void handleConfirmSendToAi()}
                  disabled={isAiRunning}
                >
                  {isAiRunning ? 'Classifying…' : 'Confirm & Send'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={handleApplyAiSuggestion}
                >
                  Apply Suggestions
                </button>
              )}
              <button
                type="button"
                className="btn btn-outline btn-block"
                onClick={() => setShowAiModal(false)}
                disabled={isAiRunning}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
