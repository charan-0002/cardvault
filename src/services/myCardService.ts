import type { MyCardProfile } from '../types/contact.ts';

const MY_CARD_KEY = 'cardvault.mycard.v1';

export const DEFAULT_INTRO_MESSAGE = 'It was a pleasure connecting with you.';

export function emptyMyCard(): MyCardProfile {
  return {
    fullName: '',
    designation: '',
    company: '',
    mobile: '',
    email: '',
    website: '',
    linkedin: '',
    address: '',
    introMessage: DEFAULT_INTRO_MESSAGE,
    cardImageDataUrl: '',
    updatedAt: 0,
  };
}

export function loadMyCard(): MyCardProfile | null {
  try {
    const raw = localStorage.getItem(MY_CARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MyCardProfile>;
    const profile: MyCardProfile = {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      designation: typeof parsed.designation === 'string' ? parsed.designation : '',
      company: typeof parsed.company === 'string' ? parsed.company : '',
      mobile: typeof parsed.mobile === 'string' ? parsed.mobile : '',
      email: typeof parsed.email === 'string' ? parsed.email : '',
      website: typeof parsed.website === 'string' ? parsed.website : '',
      linkedin: typeof parsed.linkedin === 'string' ? parsed.linkedin : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
      introMessage:
        typeof parsed.introMessage === 'string' && parsed.introMessage.trim()
          ? parsed.introMessage
          : DEFAULT_INTRO_MESSAGE,
      cardImageDataUrl:
        typeof parsed.cardImageDataUrl === 'string' &&
        parsed.cardImageDataUrl.startsWith('data:image/')
          ? parsed.cardImageDataUrl
          : '',
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
    return hasMyCardDetails(profile) ? profile : null;
  } catch {
    return null;
  }
}

export function saveMyCard(profile: Omit<MyCardProfile, 'updatedAt'>): MyCardProfile {
  const saved: MyCardProfile = {
    fullName: profile.fullName.trim(),
    designation: profile.designation.trim(),
    company: profile.company.trim(),
    mobile: profile.mobile.trim(),
    email: profile.email.trim(),
    website: profile.website.trim(),
    linkedin: profile.linkedin.trim(),
    address: profile.address.trim(),
    introMessage: profile.introMessage.trim() || DEFAULT_INTRO_MESSAGE,
    cardImageDataUrl: profile.cardImageDataUrl || '',
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(MY_CARD_KEY, JSON.stringify(saved));
  } catch {
    throw new Error(
      'Could not save My Card. If you uploaded a large image, try removing or using a smaller photo.',
    );
  }
  return saved;
}

export function deleteMyCard(): void {
  try {
    localStorage.removeItem(MY_CARD_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function hasMyCardDetails(profile: MyCardProfile | null | undefined): boolean {
  if (!profile) return false;
  return Boolean(
    profile.fullName.trim() ||
      profile.mobile.trim() ||
      profile.email.trim() ||
      profile.company.trim(),
  );
}

/**
 * Extracts a friendly first name for greeting personalization.
 * Strips common titles like "Dr.", "Mr.", "Mrs.", "Ms.", "Prof.".
 */
export function getFirstName(fullName: string): string {
  const cleaned = fullName
    .trim()
    .replace(/^(dr|mr|mrs|ms|miss|prof|er|adv|ca|shri|smt)\.?\s+/i, '')
    .trim();
  if (!cleaned) return '';
  return cleaned.split(/\s+/)[0] ?? '';
}

/**
 * Normalizes a phone number into international digits-only format for WhatsApp `wa.me`.
 * - Indian 10-digit mobile (6-9xxxxxxxxx) -> 91xxxxxxxxxx
 * - Indian leading-0 11-digit mobile (09876543210) -> 919876543210
 * - Preserves existing international country codes (e.g. +1, +44, +91, +971)
 * - Strips spaces, brackets, hyphens, and leading '+'
 * Returns '' if invalid (< 7 or > 15 digits).
 */
export function normalizeWhatsAppNumber(phone: string): string {
  const trimmed = phone.trim();
  if (!trimmed) return '';

  const hasExplicitPlus = trimmed.startsWith('+');
  let digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  // Handle "00" international prefix (e.g. 00919876543210)
  if (!hasExplicitPlus && digits.startsWith('00') && digits.length > 10) {
    digits = digits.slice(2);
  }

  // Indian mobile without country code (10 digits starting with 6-9)
  if (!hasExplicitPlus && digits.length === 10 && /^[6-9]/.test(digits)) {
    return `91${digits}`;
  }

  // Indian mobile with leading 0 (11 digits: 0 + 10-digit mobile)
  if (!hasExplicitPlus && digits.length === 11 && digits.startsWith('0') && /^[6-9]/.test(digits[1])) {
    return `91${digits.slice(1)}`;
  }

  if (digits.length < 7 || digits.length > 15) {
    return '';
  }

  return digits;
}

/**
 * Builds the dynamic WhatsApp exchange message strictly from saved My Card fields.
 * Zero LLM/API calls, skips empty fields automatically, never leaks private notes.
 */
export function generateWhatsAppCardMessage(
  recipientName: string,
  myCard: MyCardProfile,
): string {
  const firstName = getFirstName(recipientName);
  const greeting = firstName ? `Hi ${firstName} 👋` : 'Hi there 👋';
  const intro = myCard.introMessage.trim() || DEFAULT_INTRO_MESSAGE;

  const identityLines: string[] = [];
  if (myCard.fullName.trim()) identityLines.push(`*${myCard.fullName.trim()}*`);
  if (myCard.designation.trim()) identityLines.push(myCard.designation.trim());
  if (myCard.company.trim()) identityLines.push(myCard.company.trim());

  const detailLines: string[] = [];
  if (myCard.mobile.trim()) detailLines.push(`📞 ${myCard.mobile.trim()}`);
  if (myCard.email.trim()) detailLines.push(`📧 ${myCard.email.trim()}`);
  if (myCard.website.trim()) detailLines.push(`🌐 ${myCard.website.trim()}`);
  if (myCard.linkedin.trim()) detailLines.push(`🔗 ${myCard.linkedin.trim()}`);
  if (myCard.address.trim()) detailLines.push(`📍 ${myCard.address.trim()}`);

  const blocks: string[] = [
    greeting,
    intro,
    'Here are my contact details.',
  ];

  if (identityLines.length > 0) blocks.push(identityLines.join('\n'));
  if (detailLines.length > 0) blocks.push(detailLines.join('\n'));

  blocks.push('Looking forward to staying connected!');

  if (myCard.fullName.trim()) {
    blocks.push(`Best regards,\n${myCard.fullName.trim()}`);
  } else {
    blocks.push('Best regards,');
  }

  return blocks.join('\n\n');
}

/**
 * Returns a free WhatsApp Click-to-Chat link (`https://wa.me/{phone}?text={encoded}`).
 * Returns null if the recipient phone number is missing or invalid.
 */
export function buildWhatsAppUrl(recipientPhone: string, message?: string): string | null {
  const normalized = normalizeWhatsAppNumber(recipientPhone);
  if (!normalized) return null;
  if (!message || !message.trim()) {
    return `https://wa.me/${normalized}`;
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

// --- Plain text summary & vCard 3.0 ---

export function formatPlainCardText(myCard: MyCardProfile): string {
  const lines: string[] = [];
  if (myCard.fullName.trim()) lines.push(myCard.fullName.trim());
  if (myCard.designation.trim()) lines.push(myCard.designation.trim());
  if (myCard.company.trim()) lines.push(myCard.company.trim());
  if (myCard.mobile.trim()) lines.push(`Phone: ${myCard.mobile.trim()}`);
  if (myCard.email.trim()) lines.push(`Email: ${myCard.email.trim()}`);
  if (myCard.website.trim()) lines.push(`Website: ${myCard.website.trim()}`);
  if (myCard.linkedin.trim()) lines.push(`LinkedIn: ${myCard.linkedin.trim()}`);
  if (myCard.address.trim()) lines.push(`Address: ${myCard.address.trim()}`);
  return lines.join('\n');
}

function escapeVCard(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function normalizeUrlForVCard(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function generateMyCardVCard(myCard: MyCardProfile): string {
  const parts = myCard.fullName.trim().split(/\s+/).filter(Boolean);
  const last = parts.length > 1 ? parts[parts.length - 1] : '';
  const first = parts.length > 1 ? parts.slice(0, -1).join(' ') : parts[0] ?? '';

  const lines: string[] = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeVCard(myCard.fullName.trim() || myCard.company.trim() || 'My Contact')}`,
    `N:${escapeVCard(last)};${escapeVCard(first)};;;`,
  ];

  if (myCard.company.trim()) lines.push(`ORG:${escapeVCard(myCard.company.trim())}`);
  if (myCard.designation.trim()) lines.push(`TITLE:${escapeVCard(myCard.designation.trim())}`);
  if (myCard.mobile.trim()) {
    lines.push(`TEL;TYPE=CELL:${myCard.mobile.replace(/[^\d+]/g, '')}`);
  }
  if (myCard.email.trim()) lines.push(`EMAIL:${escapeVCard(myCard.email.trim())}`);
  if (myCard.website.trim()) lines.push(`URL:${normalizeUrlForVCard(myCard.website)}`);
  if (myCard.linkedin.trim()) {
    lines.push(`URL;TYPE=LinkedIn:${normalizeUrlForVCard(myCard.linkedin)}`);
  }
  if (myCard.address.trim()) lines.push(`ADR;TYPE=WORK:;;${escapeVCard(myCard.address.trim())};;;;`);

  lines.push('END:VCARD');
  return lines.join('\r\n');
}

function safeSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'my-card'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadMyCardVCard(myCard: MyCardProfile): void {
  const vcf = generateMyCardVCard(myCard);
  triggerBlobDownload(
    new Blob([vcf], { type: 'text/vcard;charset=utf-8' }),
    `${safeSlug(myCard.fullName || myCard.company)}.vcf`,
  );
}

/**
 * Generates a clean, crisp 1080x620 PNG visiting card using Canvas API.
 * Matches CardVault's minimal monochrome aesthetic and skips empty fields.
 */
export async function renderDigitalCardPng(myCard: MyCardProfile): Promise<Blob> {
  // If user uploaded their own physical/designed visiting card image, use it directly
  const width = 1080;
  const height = 620;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  // Crisp off-white background with rounded border feel
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Subtle dark accent bar on the left edge
  ctx.fillStyle = '#111111';
  ctx.fillRect(0, 0, 22, height);

  // Soft outer frame
  ctx.strokeStyle = '#e5e5e0';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  // Subtle top-right monogram / CardVault label
  ctx.fillStyle = '#9a9a9a';
  ctx.font = '500 22px Inter, -apple-system, Segoe UI, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('CardVault', width - 56, 62);

  // Optional small accent image on right if user uploaded one
  if (myCard.cardImageDataUrl) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image decode failed'));
        el.src = myCard.cardImageDataUrl!;
      });
      const boxSize = 180;
      const rx = width - 56 - boxSize;
      const ry = 100;
      const scale = Math.min(boxSize / img.naturalWidth, boxSize / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.save();
      ctx.strokeStyle = '#e5e5e0';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, boxSize, boxSize);
      ctx.drawImage(img, rx + (boxSize - dw) / 2, ry + (boxSize - dh) / 2, dw, dh);
      ctx.restore();
    } catch {
      // Ignore invalid image thumbnail silently
    }
  }

  ctx.textAlign = 'left';
  let y = 132;
  const maxTextW = myCard.cardImageDataUrl ? width - 320 : width - 150;

  if (myCard.company.trim()) {
    ctx.fillStyle = '#7b7b7b';
    ctx.font = '600 24px Inter, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(myCard.company.trim().toUpperCase(), 78, y - 42, maxTextW);
  }

  if (myCard.fullName.trim()) {
    ctx.fillStyle = '#111111';
    ctx.font = '600 58px Inter, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(myCard.fullName.trim(), 78, y + 18, maxTextW);
    y += 66;
  }

  if (myCard.designation.trim()) {
    ctx.fillStyle = '#555552';
    ctx.font = '500 30px Inter, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(myCard.designation.trim(), 78, y + 6, maxTextW);
    y += 46;
  }

  // Divider line
  y = Math.max(y + 18, 286);
  ctx.fillStyle = '#e4e4df';
  ctx.fillRect(78, y, width - 156, 2);
  y += 52;

  const details: Array<{ label: string; value: string }> = [];
  if (myCard.mobile.trim()) details.push({ label: 'Phone', value: myCard.mobile.trim() });
  if (myCard.email.trim()) details.push({ label: 'Email', value: myCard.email.trim() });
  if (myCard.website.trim()) details.push({ label: 'Web', value: myCard.website.trim() });
  if (myCard.linkedin.trim()) details.push({ label: 'LinkedIn', value: myCard.linkedin.trim() });
  if (myCard.address.trim()) details.push({ label: 'Location', value: myCard.address.trim() });

  for (const row of details) {
    if (y > height - 42) break;
    ctx.fillStyle = '#9a9a9a';
    ctx.font = '600 20px Inter, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(row.label.toUpperCase(), 78, y);

    ctx.fillStyle = '#111111';
    ctx.font = '400 26px Inter, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(row.value, 224, y, width - 290);
    y += 50;
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not generate card PNG.'))),
      'image/png',
    );
  });
}

export async function downloadMyCardPng(myCard: MyCardProfile): Promise<void> {
  const blob = await renderDigitalCardPng(myCard);
  triggerBlobDownload(blob, `${safeSlug(myCard.fullName || myCard.company)}.png`);
}

// --- Web Share API helpers with clean fallbacks ---

export async function shareMyCardText(text: string): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }
  await copyTextToClipboard(text);
  return 'copied';
}

export async function shareMyCardImage(myCard: MyCardProfile): Promise<'shared' | 'downloaded'> {
  const blob = await renderDigitalCardPng(myCard);
  const filename = `${safeSlug(myCard.fullName || myCard.company)}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `${myCard.fullName || 'My'} Visiting Card`,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export async function shareMyCardVCard(myCard: MyCardProfile): Promise<'shared' | 'downloaded'> {
  const vcf = generateMyCardVCard(myCard);
  const filename = `${safeSlug(myCard.fullName || myCard.company)}.vcf`;
  const blob = new Blob([vcf], { type: 'text/vcard;charset=utf-8' });
  const file = new File([blob], filename, { type: 'text/vcard' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `${myCard.fullName || 'My'} Contact`,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'shared';
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}
