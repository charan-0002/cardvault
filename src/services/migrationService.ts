import type { Contact } from '../types/contact.ts';
import {
  createContactInSupabase,
  isValidUuid,
  listContactsFromSupabase,
} from './contactService.ts';
import { getAllContacts, getCardImage } from './databaseService.ts';
import { findDuplicates } from './duplicateService.ts';

export interface MigrationProgress {
  current: number;
  total: number;
  label: string;
}

export interface MigrationSummary {
  totalLocal: number;
  imported: number;
  skipped: number;
  failed: number;
  errors: string[];
}

/**
 * One-time safe import from local IndexedDB (`CardVaultDB`) into Supabase.
 *
 * Guarantees:
 * - Reads existing local contacts & images WITHOUT deleting or modifying them.
 * - Preserves valid UUIDs and original created_at / updated_at timestamps.
 * - Skips records already present in Supabase (by ID, phone, email, or name+company).
 * - Reports progress and any individual row errors clearly.
 */
export async function importIndexedDbToSupabase(
  userId: string,
  onProgress?: (progress: MigrationProgress) => void,
): Promise<MigrationSummary> {
  const localContacts = await getAllContacts();
  const summary: MigrationSummary = {
    totalLocal: localContacts.length,
    imported: 0,
    skipped: 0,
    failed: 0,
    errors: [],
  };

  if (localContacts.length === 0) return summary;

  const remoteContacts: Contact[] = await listContactsFromSupabase();
  const remoteIds = new Set(remoteContacts.map((c) => c.id));

  for (let i = 0; i < localContacts.length; i++) {
    const local = localContacts[i];
    const label = local.name || local.company || local.mobile || `Contact #${i + 1}`;
    onProgress?.({ current: i + 1, total: localContacts.length, label });

    // Skip if exact ID or duplicate already exists in Supabase
    if (remoteIds.has(local.id) || findDuplicates(local, remoteContacts).length > 0) {
      summary.skipped++;
      continue;
    }

    try {
      const localImages = await getCardImage(local.id);
      const imported = await createContactInSupabase(
        userId,
        {
          name: local.name,
          designation: local.designation,
          company: local.company,
          industry: local.industry,
          mobile: local.mobile,
          officePhone: local.officePhone,
          email: local.email,
          website: local.website,
          linkedin: local.linkedin,
          socialLinks: local.socialLinks,
          address: local.address,
          pinCode: local.pinCode,
          notes: local.notes,
          eventTag: local.eventTag,
          followUpDate: local.followUpDate,
          rawOcrText: local.rawOcrText,
          ocrEngine: local.ocrEngine,
        },
        localImages
          ? {
              frontDataUrl: localImages.frontDataUrl,
              backDataUrl: localImages.backDataUrl,
            }
          : undefined,
        {
          id: isValidUuid(local.id) ? local.id : undefined,
          createdAtMs: local.createdAt,
          updatedAtMs: local.updatedAt,
        },
      );

      remoteContacts.push(imported);
      remoteIds.add(imported.id);
      summary.imported++;
    } catch (err) {
      summary.failed++;
      summary.errors.push(
        `${label}: ${err instanceof Error ? err.message : 'Unknown error'}`,
      );
    }
  }

  return summary;
}
