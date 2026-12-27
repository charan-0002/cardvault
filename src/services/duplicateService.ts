import type { Contact, ContactDraft, DuplicateMatch } from '../types/contact.ts';

/**
 * Normalizes a phone number so formatting differences like
 * "+91 98765 43210", "+91-98765-43210", and "09876543210" match cleanly.
 */
export function normalizePhoneForCompare(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  // If an Indian mobile number includes +91 / 91 / leading 0, compare last 10 digits.
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  return digits;
}

export function normalizeText(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

/**
 * Checks a candidate contact against all saved contacts in IndexedDB.
 * Returns every potential match with the reason(s) it matched.
 *
 * When editing an existing contact, pass `excludeId` so it never flags itself.
 */
export function findDuplicates(
  candidate: ContactDraft,
  existingContacts: Contact[],
  excludeId?: string,
): DuplicateMatch[] {
  const candPhones = new Set(
    [candidate.mobile, candidate.officePhone]
      .map(normalizePhoneForCompare)
      .filter((p) => p.length >= 7),
  );
  const candEmail = candidate.email.trim().toLowerCase();
  const candName = normalizeText(candidate.name);
  const candCompany = normalizeText(candidate.company);

  const matches: DuplicateMatch[] = [];

  for (const existing of existingContacts) {
    if (excludeId && existing.id === excludeId) continue;

    const reasons: DuplicateMatch['reasons'] = [];

    const existingPhones = [existing.mobile, existing.officePhone]
      .map(normalizePhoneForCompare)
      .filter((p) => p.length >= 7);

    if (existingPhones.some((p) => candPhones.has(p))) {
      reasons.push('phone');
    }

    const existingEmail = existing.email.trim().toLowerCase();
    if (candEmail && existingEmail && candEmail === existingEmail) {
      reasons.push('email');
    }

    const existingName = normalizeText(existing.name);
    const existingCompany = normalizeText(existing.company);
    if (
      candName &&
      candCompany &&
      candName === existingName &&
      candCompany === existingCompany
    ) {
      reasons.push('name-company');
    }

    if (reasons.length > 0) {
      matches.push({ existing, reasons });
    }
  }

  return matches;
}

export function formatDuplicateReason(reasons: DuplicateMatch['reasons']): string {
  const labels = reasons.map((r) => {
    switch (r) {
      case 'phone':
        return 'same phone number';
      case 'email':
        return 'same email address';
      case 'name-company':
        return 'same name and company';
    }
  });
  return labels.join(', ');
}
