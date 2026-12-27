import type {
  CardImageRecord,
  Contact,
  ContactDraft,
  ScanTestLog,
} from '../types/contact.ts';

/**
 * Local IndexedDB wrapper for CardVault.
 *
 * Why IndexedDB instead of localStorage?
 * - localStorage is synchronous and capped around ~5 MB (strings only).
 * - IndexedDB is asynchronous, supports tens/hundreds of MB, stores structured
 *   objects directly, and lets us index fields like name, company, and email.
 */

export const DB_NAME = 'CardVaultDB';
export const DB_VERSION = 1;

const CONTACTS_STORE = 'contacts';
const IMAGES_STORE = 'cardImages';
const SCAN_LOGS_STORE = 'scanLogs';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      // Contacts store — primary structured records
      if (!db.objectStoreNames.contains(CONTACTS_STORE)) {
        const contactStore = db.createObjectStore(CONTACTS_STORE, { keyPath: 'id' });
        contactStore.createIndex('name', 'name', { unique: false });
        contactStore.createIndex('company', 'company', { unique: false });
        contactStore.createIndex('email', 'email', { unique: false });
        contactStore.createIndex('createdAt', 'createdAt', { unique: false });
      }

      // Separate store for optional business card photos
      if (!db.objectStoreNames.contains(IMAGES_STORE)) {
        db.createObjectStore(IMAGES_STORE, { keyPath: 'contactId' });
      }

      // Optional personal OCR accuracy test logs (Step 15)
      if (!db.objectStoreNames.contains(SCAN_LOGS_STORE)) {
        const logStore = db.createObjectStore(SCAN_LOGS_STORE, { keyPath: 'id' });
        logStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(new Error(`Could not open local database (${DB_NAME}): ${request.error?.message ?? 'Unknown error'}`));
    };
  });

  return dbPromise;
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cv-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(new Error(request.error?.message ?? 'IndexedDB request failed.'));
  });
}

function transactionDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(new Error(tx.error?.message ?? 'IndexedDB transaction failed.'));
    tx.onabort = () => reject(new Error(tx.error?.message ?? 'IndexedDB transaction aborted.'));
  });
}

/** Inserts a new contact and returns the stored Contact with id & timestamps. */
export async function addContact(draft: ContactDraft): Promise<Contact> {
  const db = await openDatabase();
  const now = Date.now();
  const contact: Contact = {
    ...draft,
    id: generateId(),
    createdAt: now,
    updatedAt: now,
  };

  const tx = db.transaction(CONTACTS_STORE, 'readwrite');
  tx.objectStore(CONTACTS_STORE).add(contact);
  await transactionDone(tx);
  return contact;
}

/** Inserts or preserves an existing contact record during JSON backup restore. */
export async function putContactRaw(contact: Contact): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(CONTACTS_STORE, 'readwrite');
  tx.objectStore(CONTACTS_STORE).put(contact);
  await transactionDone(tx);
}

/** Returns all contacts sorted newest-first by default. */
export async function getAllContacts(): Promise<Contact[]> {
  const db = await openDatabase();
  const tx = db.transaction(CONTACTS_STORE, 'readonly');
  const results = (await requestToPromise(tx.objectStore(CONTACTS_STORE).getAll())) as Contact[];
  return results.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getContactById(id: string): Promise<Contact | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(CONTACTS_STORE, 'readonly');
  const result = (await requestToPromise(tx.objectStore(CONTACTS_STORE).get(id))) as
    | Contact
    | undefined;
  return result;
}

/** Updates an existing contact while preserving its id and createdAt timestamp. */
export async function updateContact(
  id: string,
  updates: Partial<ContactDraft>,
): Promise<Contact> {
  const existing = await getContactById(id);
  if (!existing) {
    throw new Error('Contact not found. It may have been deleted.');
  }

  const updated: Contact = {
    ...existing,
    ...updates,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  };

  const db = await openDatabase();
  const tx = db.transaction(CONTACTS_STORE, 'readwrite');
  tx.objectStore(CONTACTS_STORE).put(updated);
  await transactionDone(tx);
  return updated;
}

/** Deletes a contact and any optionally stored card images for that contact. */
export async function deleteContact(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([CONTACTS_STORE, IMAGES_STORE], 'readwrite');
  tx.objectStore(CONTACTS_STORE).delete(id);
  tx.objectStore(IMAGES_STORE).delete(id);
  await transactionDone(tx);
}

/** Searches contacts by name, company, phone, email, or event tag. */
export async function searchContacts(query: string): Promise<Contact[]> {
  const all = await getAllContacts();
  const q = query.trim().toLowerCase();
  if (!q) return all;

  const qDigits = q.replace(/\D/g, '');
  return all.filter((c) => {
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
}

// --- Optional Card Image Storage ---

export async function saveCardImage(
  contactId: string,
  frontDataUrl: string,
  backDataUrl?: string,
): Promise<void> {
  const db = await openDatabase();
  const record: CardImageRecord = {
    contactId,
    frontDataUrl,
    backDataUrl,
    updatedAt: Date.now(),
  };
  const tx = db.transaction(IMAGES_STORE, 'readwrite');
  tx.objectStore(IMAGES_STORE).put(record);
  await transactionDone(tx);
}

export async function getCardImage(contactId: string): Promise<CardImageRecord | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(IMAGES_STORE, 'readonly');
  return (await requestToPromise(tx.objectStore(IMAGES_STORE).get(contactId))) as
    | CardImageRecord
    | undefined;
}

export async function getAllCardImages(): Promise<CardImageRecord[]> {
  const db = await openDatabase();
  const tx = db.transaction(IMAGES_STORE, 'readonly');
  return (await requestToPromise(tx.objectStore(IMAGES_STORE).getAll())) as CardImageRecord[];
}

export async function deleteCardImage(contactId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(IMAGES_STORE, 'readwrite');
  tx.objectStore(IMAGES_STORE).delete(contactId);
  await transactionDone(tx);
}

export async function clearAllCardImages(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(IMAGES_STORE, 'readwrite');
  tx.objectStore(IMAGES_STORE).clear();
  await transactionDone(tx);
}

// --- Personal OCR Test Logs (Step 15) ---

export async function addScanLog(entry: Omit<ScanTestLog, 'id' | 'createdAt'>): Promise<ScanTestLog> {
  const db = await openDatabase();
  const record: ScanTestLog = {
    ...entry,
    id: generateId(),
    createdAt: Date.now(),
  };
  const tx = db.transaction(SCAN_LOGS_STORE, 'readwrite');
  tx.objectStore(SCAN_LOGS_STORE).add(record);
  await transactionDone(tx);
  return record;
}

export async function putScanLogRaw(record: ScanTestLog): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(SCAN_LOGS_STORE, 'readwrite');
  tx.objectStore(SCAN_LOGS_STORE).put(record);
  await transactionDone(tx);
}

export async function getAllScanLogs(): Promise<ScanTestLog[]> {
  const db = await openDatabase();
  const tx = db.transaction(SCAN_LOGS_STORE, 'readonly');
  const logs = (await requestToPromise(tx.objectStore(SCAN_LOGS_STORE).getAll())) as ScanTestLog[];
  return logs.sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteScanLog(id: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(SCAN_LOGS_STORE, 'readwrite');
  tx.objectStore(SCAN_LOGS_STORE).delete(id);
  await transactionDone(tx);
}

export async function clearAllScanLogs(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(SCAN_LOGS_STORE, 'readwrite');
  tx.objectStore(SCAN_LOGS_STORE).clear();
  await transactionDone(tx);
}

/** Removes all locally stored contacts, card images, and scan logs from IndexedDB. */
export async function clearAllLocalDatabase(): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([CONTACTS_STORE, IMAGES_STORE, SCAN_LOGS_STORE], 'readwrite');
  tx.objectStore(CONTACTS_STORE).clear();
  tx.objectStore(IMAGES_STORE).clear();
  tx.objectStore(SCAN_LOGS_STORE).clear();
  await transactionDone(tx);
}
