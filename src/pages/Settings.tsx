import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  clearAllCardImages,
  clearAllLocalDatabase,
  getAllCardImages,
  getAllContacts,
  getAllScanLogs,
  putContactRaw,
  putScanLogRaw,
  saveCardImage,
} from '../services/databaseService.ts';
import { findDuplicates } from '../services/duplicateService.ts';
import {
  createBackupPayload,
  downloadAllVCards,
  downloadCSV,
  downloadJsonBackup,
  parseBackupJson,
} from '../services/exportService.ts';
import {
  importIndexedDbToSupabase,
  type MigrationProgress,
  type MigrationSummary,
} from '../services/migrationService.ts';
import { isSupabaseConfigured } from '../services/supabaseClient.ts';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  DEFAULT_PROXY_ENDPOINT,
  DEFAULT_PROXY_MODEL,
  OCR_LANGUAGE_OPTIONS,
} from '../services/settingsService.ts';
import type {
  AppSettings,
  Contact,
  LlmProvider,
  OcrEngineMode,
  OcrLanguage,
} from '../types/contact.ts';

interface SettingsProps {
  settings: AppSettings;
  contacts: Contact[];
  canInstall: boolean;
  userEmail?: string | null;
  userId?: string | null;
  onSignOut?: () => Promise<void>;
  onInstallApp: () => void;
  onSettingsChange: (next: AppSettings) => void;
  onContactsChanged: () => Promise<void>;
  onNotify: (message: string, type: 'info' | 'success' | 'warning' | 'error') => void;
}

type RestoreStrategy = 'skip' | 'update' | 'add-new';

export function Settings({
  settings,
  contacts,
  canInstall,
  userEmail,
  userId,
  onSignOut,
  onInstallApp,
  onSettingsChange,
  onContactsChanged,
  onNotify,
}: SettingsProps) {
  const [includeImagesInBackup, setIncludeImagesInBackup] = useState(true);
  const [restoreStrategy, setRestoreStrategy] = useState<RestoreStrategy>('skip');
  const [savedImageCount, setSavedImageCount] = useState<number>(0);
  const [localContactCount, setLocalContactCount] = useState<number>(0);
  const [migrationProgress, setMigrationProgress] = useState<MigrationProgress | null>(null);
  const [migrationSummary, setMigrationSummary] = useState<MigrationSummary | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshStats = async () => {
    try {
      const [imgs, local] = await Promise.all([getAllCardImages(), getAllContacts()]);
      setSavedImageCount(imgs.length);
      setLocalContactCount(local.length);
    } catch {
      // Ignore stat load errors
    }
  };

  const handleImportLocalToSupabase = async () => {
    if (!userId) return;
    setIsBusy(true);
    setMigrationSummary(null);
    setMigrationProgress({ current: 0, total: localContactCount, label: 'Starting…' });
    try {
      const summary = await importIndexedDbToSupabase(userId, (p) => setMigrationProgress(p));
      setMigrationSummary(summary);
      await onContactsChanged();
      onNotify(
        `Import finished: ${summary.imported} imported, ${summary.skipped} skipped, ${summary.failed} failed.`,
        summary.failed > 0 ? 'warning' : 'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Migration failed.', 'error');
    } finally {
      setMigrationProgress(null);
      setIsBusy(false);
    }
  };

  useEffect(() => {
    void refreshStats();
  }, [contacts.length]);

  const handleBackupJson = async () => {
    setIsBusy(true);
    try {
      const [imgs, logs] = await Promise.all([getAllCardImages(), getAllScanLogs()]);
      const payload = createBackupPayload(contacts, imgs, logs, includeImagesInBackup);
      downloadJsonBackup(payload);
      onNotify(
        `Backup downloaded (${contacts.length} contacts${
          includeImagesInBackup && imgs.length ? `, ${imgs.length} images` : ''
        }).`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Backup failed.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRestoreFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsBusy(true);
    try {
      const text = await file.text();
      const payload = parseBackupJson(text);

      let added = 0;
      let updated = 0;
      let skipped = 0;
      const workingList = [...contacts];

      for (const incoming of payload.contacts) {
        const duplicates = findDuplicates(incoming, workingList);
        const exactIdMatch = workingList.find((c) => c.id === incoming.id);
        const match = exactIdMatch ?? duplicates[0]?.existing;

        if (match) {
          if (restoreStrategy === 'skip') {
            skipped++;
            continue;
          }
          if (restoreStrategy === 'update') {
            const merged: Contact = { ...incoming, id: match.id, createdAt: match.createdAt };
            await putContactRaw(merged);
            const idx = workingList.findIndex((c) => c.id === match.id);
            if (idx !== -1) workingList[idx] = merged;
            updated++;
            continue;
          }
          const copy: Contact = {
            ...incoming,
            id:
              typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
                ? crypto.randomUUID()
                : `restored-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          };
          await putContactRaw(copy);
          workingList.push(copy);
          added++;
          continue;
        }

        await putContactRaw(incoming);
        workingList.push(incoming);
        added++;
      }

      if (payload.images && payload.images.length > 0) {
        for (const img of payload.images) {
          if (workingList.some((c) => c.id === img.contactId)) {
            await saveCardImage(img.contactId, img.frontDataUrl, img.backDataUrl);
          }
        }
      }

      if (payload.scanLogs && payload.scanLogs.length > 0) {
        for (const log of payload.scanLogs) {
          await putScanLogRaw(log);
        }
      }

      await onContactsChanged();
      await refreshStats();
      onNotify(
        `Restore complete: ${added} added, ${updated} updated, ${skipped} skipped.`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not restore backup file.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleClearImages = async () => {
    const ok = window.confirm(
      `Remove all ${savedImageCount} stored card photo(s)? Your saved contacts will stay intact.`,
    );
    if (!ok) return;
    await clearAllCardImages();
    await refreshStats();
    onNotify('Stored card photos cleared.', 'success');
  };

  const handleResetLocalData = async () => {
    const ok = window.confirm(
      'Delete ALL old local contacts, photos, and logs stored in this browser? Supabase cloud data will NOT be touched.',
    );
    if (!ok) return;
    setIsBusy(true);
    try {
      await clearAllLocalDatabase();
      await refreshStats();
      await onContactsChanged();
      onNotify('All previous local data cleared. Starting fresh!', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not clear local data.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div>
      {/* Supabase Cloud Account & One-Time IndexedDB Migration */}
      {isSupabaseConfigured && userEmail && (
        <section className="card">
          <div className="section-header">
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                Cloud Vault (Supabase)
              </h2>
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                Signed in as <strong>{userEmail}</strong>
              </p>
            </div>
            {onSignOut && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => void onSignOut()}
              >
                Sign Out
              </button>
            )}
          </div>

          {localContactCount > 0 && (
            <div className="control-box" style={{ marginTop: 10 }}>
              <p className="small" style={{ margin: '0 0 8px' }}>
                Found <strong>{localContactCount}</strong> older local contact(s) in IndexedDB.
                Original local data stays untouched until you delete it.
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm btn-block"
                disabled={isBusy}
                onClick={() => void handleImportLocalToSupabase()}
              >
                {migrationProgress
                  ? `Importing ${migrationProgress.current}/${migrationProgress.total}…`
                  : 'Import Existing Contacts to Supabase'}
              </button>
            </div>
          )}

          {migrationSummary && (
            <div
              className={`status-banner ${migrationSummary.failed > 0 ? 'warning' : 'success'}`}
              style={{ marginTop: 10, marginBottom: 0 }}
            >
              <div>
                Imported <strong>{migrationSummary.imported}</strong>, skipped{' '}
                <strong>{migrationSummary.skipped}</strong>, failed{' '}
                <strong>{migrationSummary.failed}</strong>.
                {migrationSummary.errors.length > 0 && (
                  <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
                    {migrationSummary.errors.slice(0, 3).map((msg, i) => (
                      <li key={i}>{msg}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Essential Scanning Preferences */}
      <section className="card">
        <h1 className="card-title">Scanning</h1>

        <div className="form-grid two-col">
          <div className="field-group">
            <label className="field-label" htmlFor="default-engine">
              OCR Engine
            </label>
            <select
              id="default-engine"
              className="select"
              value={settings.ocrEngine}
              onChange={(e) =>
                onSettingsChange({ ...settings, ocrEngine: e.target.value as OcrEngineMode })
              }
            >
              <option value="tesseract">Tesseract.js</option>
              <option value="paddle">PaddleOCR.js</option>
              <option value="both">Compare Both</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="ocr-lang-select">
              Language
            </label>
            <select
              id="ocr-lang-select"
              className="select"
              value={settings.ocrLanguage}
              onChange={(e) =>
                onSettingsChange({ ...settings, ocrLanguage: e.target.value as OcrLanguage })
              }
            >
              {OCR_LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="control-box" style={{ marginTop: 12 }}>
          <label className="toggle-row" htmlFor="pref-store-images">
            <div>
              <strong>Save card photos</strong>
              <div className="muted small">
                Keep a copy of scanned cards on this device
                {savedImageCount > 0 ? ` (${savedImageCount} saved)` : ''}.
              </div>
            </div>
            <input
              id="pref-store-images"
              type="checkbox"
              checked={settings.storeCardImages}
              onChange={(e) =>
                onSettingsChange({ ...settings, storeCardImages: e.target.checked })
              }
            />
          </label>
        </div>

        {savedImageCount > 0 && (
          <button
            type="button"
            className="btn btn-danger btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => void handleClearImages()}
          >
            Clear Saved Photos ({savedImageCount})
          </button>
        )}
      </section>

      {/* Optional AI Assistant (stays compact when turned off) */}
      <section className="card">
        <label className="toggle-row" htmlFor="llm-enable-toggle">
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              Optional AI Assistant
            </h2>
            <div className="muted small">
              Helps sort confusing names, companies, and roles. Off by default.
            </div>
          </div>
          <input
            id="llm-enable-toggle"
            type="checkbox"
            checked={settings.llm.enabled}
            onChange={(e) =>
              onSettingsChange({
                ...settings,
                llm: { ...settings.llm, enabled: e.target.checked },
              })
            }
          />
        </label>

        {settings.llm.enabled && (
          <div className="form-grid two-col" style={{ marginTop: 14 }}>
            <div className="field-group">
              <label className="field-label" htmlFor="llm-provider">
                Provider
              </label>
              <select
                id="llm-provider"
                className="select"
                value={settings.llm.provider}
                onChange={(e) => {
                  const provider = e.target.value as LlmProvider;
                  onSettingsChange({
                    ...settings,
                    llm: {
                      ...settings.llm,
                      provider,
                      endpoint:
                        provider === 'ollama' ? DEFAULT_OLLAMA_ENDPOINT : DEFAULT_PROXY_ENDPOINT,
                      model: provider === 'ollama' ? DEFAULT_OLLAMA_MODEL : DEFAULT_PROXY_MODEL,
                    },
                  });
                }}
              >
                <option value="ollama">Local Ollama</option>
                <option value="local-proxy">Local Proxy (Groq)</option>
              </select>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="llm-model">
                Model
              </label>
              <input
                id="llm-model"
                type="text"
                className="input"
                value={settings.llm.model}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    llm: { ...settings.llm, model: e.target.value },
                  })
                }
                placeholder={DEFAULT_PROXY_MODEL}
              />
            </div>

            <div className="field-group" style={{ gridColumn: '1 / -1' }}>
              <label className="field-label" htmlFor="llm-endpoint">
                Endpoint URL
              </label>
              <input
                id="llm-endpoint"
                type="url"
                className="input"
                value={settings.llm.endpoint}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    llm: { ...settings.llm, endpoint: e.target.value },
                  })
                }
                placeholder={DEFAULT_PROXY_ENDPOINT}
              />
            </div>
          </div>
        )}
      </section>

      {/* Backup & Restore */}
      <section className="card">
        <h2 className="card-title">Backup &amp; Export</h2>
        <p className="card-subtitle">
          Contacts stay only in this browser. Export a backup so you never lose them.
        </p>

        <div className="btn-row" style={{ marginBottom: 12 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={() => void handleBackupJson()}
            disabled={isBusy}
          >
            Backup JSON
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ flex: 1 }}
            onClick={() => {
              if (contacts.length === 0) return onNotify('No contacts to export.', 'info');
              downloadAllVCards(contacts);
            }}
            disabled={isBusy}
          >
            Export VCF
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ flex: 1 }}
            onClick={() => {
              if (contacts.length === 0) return onNotify('No contacts to export.', 'info');
              downloadCSV(contacts);
            }}
            disabled={isBusy}
          >
            Export CSV
          </button>
        </div>

        {savedImageCount > 0 && (
          <label
            className="toggle-row"
            htmlFor="backup-include-images"
            style={{ marginBottom: 12, fontSize: '0.88rem' }}
          >
            <span>Include saved photos in JSON backup</span>
            <input
              id="backup-include-images"
              type="checkbox"
              checked={includeImagesInBackup}
              onChange={(e) => setIncludeImagesInBackup(e.target.checked)}
            />
          </label>
        )}

        <hr className="divider" />

        <div className="field-group" style={{ marginBottom: 10 }}>
          <label className="field-label" htmlFor="restore-strategy">
            Duplicate handling on restore
          </label>
          <select
            id="restore-strategy"
            className="select"
            value={restoreStrategy}
            onChange={(e) => setRestoreStrategy(e.target.value as RestoreStrategy)}
          >
            <option value="skip">Skip duplicates</option>
            <option value="update">Update existing</option>
            <option value="add-new">Save as separate copy</option>
          </select>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="visually-hidden"
          onChange={handleRestoreFile}
        />
        <button
          type="button"
          className="btn btn-outline btn-block"
          onClick={() => fileInputRef.current?.click()}
          disabled={isBusy}
        >
          Restore from JSON Backup
        </button>

        {localContactCount > 0 && (
          <button
            type="button"
            className="btn btn-danger btn-block btn-sm"
            style={{ marginTop: 10 }}
            onClick={() => void handleResetLocalData()}
            disabled={isBusy}
          >
            Clear All Previous Local Data ({localContactCount})
          </button>
        )}
      </section>

      {/* Install on Phone */}
      <section className="card">
        <h2 className="card-title">Install App</h2>
        {canInstall ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={onInstallApp}
          >
            Install CardVault
          </button>
        ) : (
          <p className="muted small" style={{ margin: 0 }}>
            <strong>Android Chrome:</strong> Menu (⋮) → <em>Install app</em> ·{' '}
            <strong>iPhone Safari:</strong> <em>Share</em> → <em>Add to Home Screen</em>.
          </p>
        )}
      </section>
    </div>
  );
}
