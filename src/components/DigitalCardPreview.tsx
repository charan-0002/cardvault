import type { MyCardProfile } from '../types/contact.ts';

interface DigitalCardPreviewProps {
  profile: MyCardProfile;
}

/**
 * Live digital visiting card preview matching CardVault's monochrome aesthetic.
 * Automatically hides every empty field so the card always looks crisp.
 */
export function DigitalCardPreview({ profile }: DigitalCardPreviewProps) {
  const hasAnyHeader =
    profile.company.trim() || profile.fullName.trim() || profile.designation.trim();

  const details: Array<{ label: string; value: string }> = [];
  if (profile.mobile.trim()) details.push({ label: 'Phone', value: profile.mobile.trim() });
  if (profile.email.trim()) details.push({ label: 'Email', value: profile.email.trim() });
  if (profile.website.trim()) details.push({ label: 'Web', value: profile.website.trim() });
  if (profile.linkedin.trim()) details.push({ label: 'LinkedIn', value: profile.linkedin.trim() });
  if (profile.address.trim()) details.push({ label: 'Location', value: profile.address.trim() });

  if (!hasAnyHeader && details.length === 0 && !profile.cardImageDataUrl) {
    return (
      <div className="digital-card digital-card-empty">
        <p className="muted" style={{ margin: 0 }}>
          Fill in your details below to preview your digital visiting card.
        </p>
      </div>
    );
  }

  return (
    <div className="digital-card" aria-label="Digital visiting card preview">
      <div className="digital-card-stripe" aria-hidden="true" />
      <div className="digital-card-body">
        <div className="digital-card-top">
          <div style={{ minWidth: 0, flex: 1 }}>
            {profile.company.trim() && (
              <div className="digital-card-company">{profile.company.trim()}</div>
            )}
            {profile.fullName.trim() && (
              <div className="digital-card-name">{profile.fullName.trim()}</div>
            )}
            {profile.designation.trim() && (
              <div className="digital-card-role">{profile.designation.trim()}</div>
            )}
          </div>
          {profile.cardImageDataUrl && (
            <img
              src={profile.cardImageDataUrl}
              alt="Uploaded card visual"
              className="digital-card-thumb"
            />
          )}
        </div>

        {details.length > 0 && (
          <div className="digital-card-details">
            {details.map((row) => (
              <div key={row.label} className="digital-card-row">
                <span className="digital-card-label">{row.label}</span>
                <span className="digital-card-value">{row.value}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
