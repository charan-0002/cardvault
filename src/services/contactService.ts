import type { Contact, ContactDraft } from '../types/contact.ts';
import { deleteCardImages, uploadCardImage } from './imageStorageService.ts';
import { requireSupabase } from './supabaseClient.ts';

/**
 * Supabase PostgreSQL row shape for `public.contacts`.
 */
export interface SupabaseContactRow {
  id: string;
  user_id: string;
  full_name: string;
  designation: string;
  company: string;
  industry: string;
  mobile_number: string;
  office_number: string;
  email: string;
  website: string;
  address: string;
  pin_code: string;
  linkedin: string;
  social_handles: string;
  front_image_path: string | null;
  back_image_path: string | null;
  raw_ocr_text: string;
  ocr_engine: string;
  event_tag: string;
  notes: string;
  follow_up_date: string | null;
  created_at: string;
  updated_at: string;
}

const CONTACT_SELECT_COLUMNS = [
  'id',
  'user_id',
  'full_name',
  'designation',
  'company',
  'industry',
  'mobile_number',
  'office_number',
  'email',
  'website',
  'address',
  'pin_code',
  'linkedin',
  'social_handles',
  'front_image_path',
  'back_image_path',
  'raw_ocr_text',
  'ocr_engine',
  'event_tag',
  'notes',
  'follow_up_date',
  'created_at',
  'updated_at',
].join(',');

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback RFC4122 v4 UUID for older environments
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function isValidUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

/** Converts a PostgreSQL row into CardVault's frontend `Contact` model. */
export function mapRowToContact(row: SupabaseContactRow): Contact {
  return {
    id: row.id,
    name: row.full_name ?? '',
    designation: row.designation ?? '',
    company: row.company ?? '',
    industry: row.industry ?? '',
    mobile: row.mobile_number ?? '',
    officePhone: row.office_number ?? '',
    email: row.email ?? '',
    website: row.website ?? '',
    address: row.address ?? '',
    pinCode: row.pin_code ?? '',
    linkedin: row.linkedin ?? '',
    socialLinks: row.social_handles ?? '',
    frontImagePath: row.front_image_path ?? undefined,
    backImagePath: row.back_image_path ?? undefined,
    rawOcrText: row.raw_ocr_text ?? '',
    ocrEngine: row.ocr_engine ?? '',
    eventTag: row.event_tag ?? '',
    notes: row.notes ?? '',
    followUpDate: row.follow_up_date ?? undefined,
    createdAt: Date.parse(row.created_at) || Date.now(),
    updatedAt: Date.parse(row.updated_at) || Date.now(),
  };
}

/** Converts a `ContactDraft` into columns accepted by PostgreSQL. */
export function mapDraftToColumns(draft: ContactDraft) {
  return {
    full_name: draft.name.trim(),
    designation: draft.designation.trim(),
    company: draft.company.trim(),
    industry: (draft.industry ?? '').trim(),
    mobile_number: draft.mobile.trim(),
    office_number: draft.officePhone.trim(),
    email: draft.email.trim(),
    website: draft.website.trim(),
    address: draft.address.trim(),
    pin_code: draft.pinCode.trim(),
    linkedin: (draft.linkedin ?? '').trim(),
    social_handles: (draft.socialLinks ?? '').trim(),
    raw_ocr_text: draft.rawOcrText ?? '',
    ocr_engine: draft.ocrEngine ?? '',
    event_tag: draft.eventTag.trim(),
    notes: draft.notes.trim(),
    follow_up_date: draft.followUpDate?.trim() || null,
  };
}

/**
 * CREATE:
 * 1. Generate a unique UUID.
 * 2. Compress & upload optional front/back card images to private Storage.
 * 3. Insert the contact row referencing those storage paths.
 * 4. If DB insert fails, automatically remove uploaded orphan images!
 */
export async function createContactInSupabase(
  userId: string,
  draft: ContactDraft,
  images?: { frontDataUrl?: string | null; backDataUrl?: string | null },
  options?: { id?: string; createdAtMs?: number; updatedAtMs?: number },
): Promise<Contact> {
  const client = requireSupabase();
  const contactId = options?.id && isValidUuid(options.id) ? options.id : generateUuid();

  let frontImagePath: string | null = null;
  let backImagePath: string | null = null;
  const uploadedPaths: string[] = [];

  try {
    if (images?.frontDataUrl) {
      frontImagePath = await uploadCardImage(userId, contactId, 'front', images.frontDataUrl);
      uploadedPaths.push(frontImagePath);
    }
    if (images?.backDataUrl) {
      backImagePath = await uploadCardImage(userId, contactId, 'back', images.backDataUrl);
      uploadedPaths.push(backImagePath);
    }

    const rowToInsert: Record<string, unknown> = {
      id: contactId,
      user_id: userId,
      ...mapDraftToColumns(draft),
      front_image_path: frontImagePath,
      back_image_path: backImagePath,
    };

    if (options?.createdAtMs) {
      rowToInsert.created_at = new Date(options.createdAtMs).toISOString();
    }
    if (options?.updatedAtMs) {
      rowToInsert.updated_at = new Date(options.updatedAtMs).toISOString();
    }

    const { data, error } = await client
      .from('contacts')
      .insert(rowToInsert)
      .select(CONTACT_SELECT_COLUMNS)
      .single();

    if (error || !data) {
      throw new Error(error?.message || 'Failed to insert contact into Supabase.');
    }

    return mapRowToContact(data as unknown as SupabaseContactRow);
  } catch (err) {
    // Clean up any images uploaded before the failure so no orphan files stay in Storage
    if (uploadedPaths.length > 0) {
      try {
        await deleteCardImages(uploadedPaths);
      } catch {
        // Ignore secondary cleanup error; surface original failure clearly
      }
    }
    throw err instanceof Error ? err : new Error('Could not save contact to Supabase.');
  }
}

/**
 * READ: Fetches all contacts for the signed-in user (newest first).
 * Deliberately does NOT download visiting card images for speed & bandwidth savings.
 */
export async function listContactsFromSupabase(): Promise<Contact[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('contacts')
    .select(CONTACT_SELECT_COLUMNS)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Could not load contacts from Supabase: ${error.message}`);
  }

  return ((data ?? []) as unknown as SupabaseContactRow[]).map(mapRowToContact);
}

/**
 * UPDATE: Updates text/metadata fields WITHOUT re-uploading existing images.
 */
export async function updateContactInSupabase(
  contactId: string,
  draft: ContactDraft,
): Promise<Contact> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('contacts')
    .update(mapDraftToColumns(draft))
    .eq('id', contactId)
    .select(CONTACT_SELECT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message || 'Could not update contact in Supabase.');
  }
  return mapRowToContact(data as unknown as SupabaseContactRow);
}

/**
 * Replaces a contact's front or back visiting card image safely:
 * 1. Upload the NEW image first (unique suffix avoids stale browser cache).
 * 2. Update the PostgreSQL path reference.
 * 3. Only AFTER DB succeeds, delete the previous image.
 */
export async function replaceContactImageInSupabase(
  userId: string,
  contact: Contact,
  side: 'front' | 'back',
  sourceDataUrl: string,
): Promise<Contact> {
  const client = requireSupabase();
  const previousPath = side === 'front' ? contact.frontImagePath : contact.backImagePath;
  const newPath = await uploadCardImage(
    userId,
    contact.id,
    side,
    sourceDataUrl,
    String(Date.now()),
  );

  const patch =
    side === 'front' ? { front_image_path: newPath } : { back_image_path: newPath };

  const { data, error } = await client
    .from('contacts')
    .update(patch)
    .eq('id', contact.id)
    .select(CONTACT_SELECT_COLUMNS)
    .single();

  if (error || !data) {
    // Roll back the newly uploaded file so it doesn't become an orphan
    try {
      await deleteCardImages([newPath]);
    } catch {
      // Ignore cleanup error
    }
    throw new Error(error?.message || `Failed to update ${side} image reference.`);
  }

  // Delete the previous image cleanly after DB reference points to the new file
  if (previousPath && previousPath !== newPath) {
    try {
      await deleteCardImages([previousPath]);
    } catch {
      // Non-fatal; DB already points to the new valid image
    }
  }

  return mapRowToContact(data as unknown as SupabaseContactRow);
}

/**
 * DELETE: Removes the database record first, then deletes associated front/back images.
 */
export async function deleteContactFromSupabase(contact: Contact): Promise<void> {
  const client = requireSupabase();
  const { error } = await client.from('contacts').delete().eq('id', contact.id);
  if (error) {
    throw new Error(`Could not delete contact: ${error.message}`);
  }

  const paths = [contact.frontImagePath, contact.backImagePath].filter(Boolean);
  if (paths.length > 0) {
    try {
      await deleteCardImages(paths);
    } catch (storageErr) {
      // Contact row is gone; warn so user knows storage cleanup can be checked
      console.warn('Contact deleted, but image cleanup failed:', storageErr);
    }
  }
}
