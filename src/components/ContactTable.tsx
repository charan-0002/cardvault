import type { Contact } from '../types/contact.ts';

interface ContactTableProps {
  contacts: Contact[];
  onView: (contact: Contact) => void;
  onEdit: (contact: Contact) => void;
  onDelete: (contact: Contact) => void;
  /** When true, switches to a compact table on wider screens and cards on mobile. */
  responsiveTable?: boolean;
}

function formatShortDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
  });
}

function getDisplayTitle(contact: Contact): string {
  return (
    contact.name.trim() ||
    contact.company.trim() ||
    contact.mobile.trim() ||
    contact.officePhone.trim() ||
    contact.email.trim() ||
    'Contact'
  );
}

export function ContactTable({
  contacts,
  onView,
  onEdit,
  onDelete,
  responsiveTable = true,
}: ContactTableProps) {
  if (contacts.length === 0) {
    return null;
  }

  // Only render optional table columns when at least one contact has that value filled
  const hasAnyCompany = contacts.some((c) => c.company.trim().length > 0);
  const hasAnyDesignation = contacts.some((c) => c.designation.trim().length > 0);
  const hasAnyPhone = contacts.some(
    (c) => c.mobile.trim().length > 0 || c.officePhone.trim().length > 0,
  );
  const hasAnyEmail = contacts.some((c) => c.email.trim().length > 0);
  const hasAnyTag = contacts.some((c) => c.eventTag.trim().length > 0);

  return (
    <>
      {/* Mobile-friendly contact cards */}
      <div className={`contact-cards ${responsiveTable ? 'desktop-table-mode' : ''}`}>
        {contacts.map((contact) => {
          const title = getDisplayTitle(contact);
          const subtitle = [
            contact.designation.trim(),
            contact.company.trim() !== title ? contact.company.trim() : '',
          ]
            .filter(Boolean)
            .join(' · ');

          const phone = contact.mobile.trim() || contact.officePhone.trim();
          const showPhone = phone && phone !== title;
          const showEmail = contact.email.trim() && contact.email.trim() !== title;
          const hasMeta = Boolean(showPhone || showEmail || contact.eventTag.trim());

          return (
            <div key={contact.id} className="contact-card">
              <div className="contact-card-top">
                <div style={{ minWidth: 0, cursor: 'pointer' }} onClick={() => onView(contact)}>
                  <p className="contact-name">{title}</p>
                  {subtitle && <p className="contact-sub">{subtitle}</p>}
                </div>
                <span className="muted small">{formatShortDate(contact.createdAt)}</span>
              </div>

              {hasMeta && (
                <div className="contact-meta">
                  {showPhone && <span>{phone}</span>}
                  {showEmail && <span>{contact.email.trim()}</span>}
                  {contact.eventTag.trim() && (
                    <span className="tag-pill">{contact.eventTag.trim()}</span>
                  )}
                </div>
              )}

              <div className="btn-row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onView(contact)}
                >
                  View
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onEdit(contact)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => onDelete(contact)}
                >
                  Delete
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Desktop table view */}
      {responsiveTable && (
        <div className="table-wrap">
          <table className="contact-table">
            <thead>
              <tr>
                <th>Name</th>
                {hasAnyCompany && <th>Company</th>}
                {hasAnyDesignation && <th>Designation</th>}
                {hasAnyPhone && <th>Mobile</th>}
                {hasAnyEmail && <th>Email</th>}
                {hasAnyTag && <th>Tag</th>}
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {contacts.map((contact) => {
                const title = getDisplayTitle(contact);
                const phone = contact.mobile.trim() || contact.officePhone.trim();
                return (
                  <tr key={contact.id}>
                    <td>
                      <button
                        type="button"
                        className="btn-link"
                        style={{ padding: 0, textAlign: 'left' }}
                        onClick={() => onView(contact)}
                      >
                        {title}
                      </button>
                    </td>
                    {hasAnyCompany && (
                      <td>{contact.company.trim() !== title ? contact.company.trim() : ''}</td>
                    )}
                    {hasAnyDesignation && <td>{contact.designation.trim()}</td>}
                    {hasAnyPhone && <td>{phone !== title ? phone : ''}</td>}
                    {hasAnyEmail && (
                      <td>{contact.email.trim() !== title ? contact.email.trim() : ''}</td>
                    )}
                    {hasAnyTag && (
                      <td>
                        {contact.eventTag.trim() && (
                          <span className="tag-pill">{contact.eventTag.trim()}</span>
                        )}
                      </td>
                    )}
                    <td className="muted small">{formatShortDate(contact.createdAt)}</td>
                    <td>
                      <div className="btn-row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onView(contact)}
                        >
                          View
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => onEdit(contact)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onDelete(contact)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
