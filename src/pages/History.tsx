import { useMemo, useState } from 'react';
import { ContactTable } from '../components/ContactTable.tsx';
import { downloadAllVCards, downloadCSV } from '../services/exportService.ts';
import type { Contact } from '../types/contact.ts';

interface HistoryProps {
  contacts: Contact[];
  onViewContact: (contact: Contact) => void;
  onEditContact: (contact: Contact) => void;
  onDeleteContact: (contact: Contact) => Promise<void>;
  onGoToScanner: () => void;
  onNotify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

type SortOption = 'newest' | 'oldest' | 'name-asc' | 'name-desc' | 'company-asc';

export function History({
  contacts,
  onViewContact,
  onEditContact,
  onDeleteContact,
  onGoToScanner,
  onNotify,
}: HistoryProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  const filteredContacts = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, '');

    const filtered = !q
      ? [...contacts]
      : contacts.filter((c) => {
          const textMatch =
            c.name.toLowerCase().includes(q) ||
            c.company.toLowerCase().includes(q) ||
            c.designation.toLowerCase().includes(q) ||
            (c.industry ?? '').toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.eventTag.toLowerCase().includes(q) ||
            c.address.toLowerCase().includes(q);
          const phoneMatch =
            c.mobile.toLowerCase().includes(q) ||
            c.officePhone.toLowerCase().includes(q) ||
            (qDigits.length >= 3 &&
              (c.mobile.replace(/\D/g, '').includes(qDigits) ||
                c.officePhone.replace(/\D/g, '').includes(qDigits)));
          return textMatch || phoneMatch;
        });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return b.createdAt - a.createdAt;
        case 'oldest':
          return a.createdAt - b.createdAt;
        case 'name-asc':
          return (a.name || a.company).localeCompare(b.name || b.company);
        case 'name-desc':
          return (b.name || b.company).localeCompare(a.name || a.company);
        case 'company-asc':
          return (a.company || a.name).localeCompare(b.company || b.name);
      }
    });

    return filtered;
  }, [contacts, query, sortBy]);

  const handleExportCsv = () => {
    if (contacts.length === 0) {
      onNotify('No contacts to export yet.', 'info');
      return;
    }
    downloadCSV(filteredContacts);
    onNotify(`Exported ${filteredContacts.length} contact(s) as CSV.`, 'success');
  };

  const handleExportVcf = () => {
    if (contacts.length === 0) {
      onNotify('No contacts to export yet.', 'info');
      return;
    }
    downloadAllVCards(filteredContacts);
    onNotify(`Exported ${filteredContacts.length} contact(s) as VCF.`, 'success');
  };

  return (
    <div>
      <section className="card">
        <div className="section-header">
          <div>
            <h1 className="card-title" style={{ marginBottom: 2 }}>
              Contact History
            </h1>
            <span className="muted small">
              {contacts.length} {contacts.length === 1 ? 'contact' : 'contacts'} stored locally on
              this device
            </span>
          </div>
          {contacts.length > 0 && (
            <div className="btn-row" style={{ gap: 6 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={handleExportCsv}>
                CSV
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleExportVcf}>
                VCF
              </button>
            </div>
          )}
        </div>

        <div className="toolbar">
          <input
            type="search"
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, company, phone, email…"
            aria-label="Search contacts"
          />
          <select
            className="select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortOption)}
            aria-label="Sort contacts"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="name-asc">Name (A–Z)</option>
            <option value="name-desc">Name (Z–A)</option>
            <option value="company-asc">Company (A–Z)</option>
          </select>
        </div>

        {contacts.length === 0 ? (
          <div className="empty-state">
            <p style={{ marginTop: 0 }}>You haven&apos;t saved any business cards yet.</p>
            <button type="button" className="btn btn-primary" onClick={onGoToScanner}>
              Scan First Card
            </button>
          </div>
        ) : filteredContacts.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0 }}>No contacts match &ldquo;{query}&rdquo;.</p>
          </div>
        ) : (
          <ContactTable
            contacts={filteredContacts}
            onView={onViewContact}
            onEdit={onEditContact}
            onDelete={(c) => void onDeleteContact(c)}
            responsiveTable={true}
          />
        )}
      </section>
    </div>
  );
}
