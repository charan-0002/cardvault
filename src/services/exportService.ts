import type {
  BackupPayload,
  CardImageRecord,
  Contact,
  ScanTestLog,
} from '../types/contact.ts';

/** Escapes special characters required by RFC 6350 / vCard 3.0. */
function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length === 1) return { first: parts[0], last: '' };
  const last = parts[parts.length - 1];
  const first = parts.slice(0, -1).join(' ');
  return { first, last };
}

function safeFileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'contact';
}

/** Validates and returns a safe http/https URL, or null if invalid or unsafe. */
export function safeExternalUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname.includes('.')) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function safeTelHref(phone: string): string | null {
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  if (cleaned.replace(/\D/g, '').length < 6) return null;
  return `tel:${cleaned}`;
}

export function safeWhatsAppHref(phone: string): string | null {
  let digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  // Assume India (+91) for 10-digit mobile numbers starting with 6-9
  if (digits.length === 10 && /^[6-9]/.test(digits)) {
    digits = `91${digits}`;
  }
  return `https://wa.me/${digits}`;
}

export function safeMailtoHref(email: string): string | null {
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  return `mailto:${encodeURIComponent(trimmed)}`;
}

export function safeMapsHref(address: string, pinCode: string): string | null {
  const query = [address.trim(), pinCode.trim()].filter(Boolean).join(' ');
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function safeLinkedInHref(name: string, company: string): string | null {
  const query = [name.trim(), company.trim()].filter(Boolean).join(' ');
  if (!query) return null;
  return `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`;
}

/** Generates a standards-compliant vCard 3.0 string for one contact. */
export function generateVCard(contact: Contact): string {
  const { first, last } = splitName(contact.name);
  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCard(contact.name || contact.company || 'Unnamed Contact')}`,
    `N:${escapeVCard(last)};${escapeVCard(first)};;;`,
  ];

  if (contact.company) lines.push(`ORG:${escapeVCard(contact.company)}`);
  if (contact.designation) lines.push(`TITLE:${escapeVCard(contact.designation)}`);
  if (contact.industry) lines.push(`CATEGORIES:${escapeVCard(contact.industry)}`);
  if (contact.mobile) lines.push(`TEL;TYPE=CELL:${contact.mobile.replace(/[^\d+]/g, '')}`);
  if (contact.officePhone) {
    lines.push(`TEL;TYPE=WORK:${contact.officePhone.replace(/[^\d+]/g, '')}`);
  }
  if (contact.email) lines.push(`EMAIL:${escapeVCard(contact.email)}`);

  const url = safeExternalUrl(contact.website);
  if (url) lines.push(`URL:${url}`);

  if (contact.address || contact.pinCode) {
    lines.push(
      `ADR;TYPE=WORK:;;${escapeVCard(contact.address)};;;${escapeVCard(contact.pinCode)};`,
    );
  }

  const noteParts = [
    contact.industry ? `Industry: ${contact.industry}` : '',
    contact.socialLinks ? `Social: ${contact.socialLinks}` : '',
    contact.eventTag ? `Event: ${contact.eventTag}` : '',
    contact.notes ? contact.notes : '',
  ].filter(Boolean);
  if (noteParts.length > 0) {
    lines.push(`NOTE:${escapeVCard(noteParts.join(' | '))}`);
  }

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

export function generateAllVCards(contacts: Contact[]): string {
  return contacts.map(generateVCard).join('\r\n');
}

function escapeCsvCell(value: string): string {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCSV(contacts: Contact[]): string {
  const headers = [
    'Name',
    'Designation',
    'Company',
    'Industry',
    'Mobile',
    'Office Phone',
    'Email',
    'Website',
    'Social Links',
    'Address',
    'PIN Code',
    'Event Tag',
    'Notes',
    'Created At',
    'Updated At',
  ];

  const rows = contacts.map((c) => [
    c.name,
    c.designation,
    c.company,
    c.industry ?? '',
    c.mobile,
    c.officePhone,
    c.email,
    c.website,
    c.socialLinks ?? '',
    c.address,
    c.pinCode,
    c.eventTag,
    c.notes,
    new Date(c.createdAt).toISOString(),
    new Date(c.updatedAt).toISOString(),
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function createBackupPayload(
  contacts: Contact[],
  images: CardImageRecord[],
  scanLogs: ScanTestLog[],
  includeImages: boolean,
): BackupPayload {
  const payload: BackupPayload = {
    app: 'CardVault',
    version: 1,
    exportedAt: new Date().toISOString(),
    contacts,
    scanLogs,
  };
  if (includeImages && images.length > 0) {
    payload.images = images;
  }
  return payload;
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Validates and parses an uploaded JSON backup file before restoration. */
export function parseBackupJson(jsonText: string): BackupPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup format: expected a JSON object.');
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.contacts)) {
    throw new Error('Invalid backup format: missing "contacts" list.');
  }

  const now = Date.now();
  const contacts: Contact[] = obj.contacts.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new Error(`Invalid contact entry at index ${idx}.`);
    }
    const c = item as Record<string, unknown>;
    return {
      id: asString(c.id) || `restored-${now}-${idx}`,
      name: asString(c.name),
      designation: asString(c.designation),
      company: asString(c.company),
      industry: asString(c.industry),
      mobile: asString(c.mobile),
      officePhone: asString(c.officePhone),
      email: asString(c.email),
      website: asString(c.website),
      socialLinks: asString(c.socialLinks),
      address: asString(c.address),
      pinCode: asString(c.pinCode),
      notes: asString(c.notes),
      eventTag: asString(c.eventTag),
      createdAt: typeof c.createdAt === 'number' ? c.createdAt : now,
      updatedAt: typeof c.updatedAt === 'number' ? c.updatedAt : now,
    };
  });

  const images: CardImageRecord[] | undefined = Array.isArray(obj.images)
    ? obj.images
        .filter((img): img is Record<string, unknown> => Boolean(img && typeof img === 'object'))
        .map((img) => ({
          contactId: asString(img.contactId),
          frontDataUrl: asString(img.frontDataUrl),
          backDataUrl: typeof img.backDataUrl === 'string' ? img.backDataUrl : undefined,
          updatedAt: typeof img.updatedAt === 'number' ? img.updatedAt : now,
        }))
        .filter((img) => img.contactId && img.frontDataUrl.startsWith('data:image/'))
    : undefined;

  const scanLogs: ScanTestLog[] | undefined = Array.isArray(obj.scanLogs)
    ? obj.scanLogs
        .filter((log): log is Record<string, unknown> => Boolean(log && typeof log === 'object'))
        .map((log, idx) => ({
          id: asString(log.id) || `log-${now}-${idx}`,
          cardLabel: asString(log.cardLabel),
          engine: asString(log.engine) || 'tesseract.js',
          language: (asString(log.language) || 'eng') as ScanTestLog['language'],
          durationMs: typeof log.durationMs === 'number' ? log.durationMs : 0,
          ocrConfidence: typeof log.ocrConfidence === 'number' ? log.ocrConfidence : 0,
          incorrectFields: Array.isArray(log.incorrectFields)
            ? (log.incorrectFields.filter((f) => typeof f === 'string') as ScanTestLog['incorrectFields'])
            : [],
          manualCorrections: typeof log.manualCorrections === 'number' ? log.manualCorrections : 0,
          notes: asString(log.notes),
          createdAt: typeof log.createdAt === 'number' ? log.createdAt : now,
        }))
    : undefined;

  return {
    app: 'CardVault',
    version: 1,
    exportedAt: asString(obj.exportedAt) || new Date().toISOString(),
    contacts,
    images,
    scanLogs,
  };
}

function triggerDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function todayStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

export function downloadVCard(contact: Contact): void {
  const vcf = generateVCard(contact);
  triggerDownload(vcf, `${safeFileSlug(contact.name || contact.company)}.vcf`, 'text/vcard;charset=utf-8');
}

export function downloadAllVCards(contacts: Contact[]): void {
  const vcf = generateAllVCards(contacts);
  triggerDownload(vcf, `cardvault-contacts-${todayStamp()}.vcf`, 'text/vcard;charset=utf-8');
}

export function downloadCSV(contacts: Contact[]): void {
  const csv = generateCSV(contacts);
  triggerDownload(csv, `cardvault-contacts-${todayStamp()}.csv`, 'text/csv;charset=utf-8');
}

export function downloadJsonBackup(payload: BackupPayload): void {
  const json = JSON.stringify(payload, null, 2);
  triggerDownload(json, `cardvault-backup-${todayStamp()}.json`, 'application/json;charset=utf-8');
}
