import { useCallback, useEffect, useState } from 'react';
import { ContactDetail } from './components/ContactDetail.tsx';
import { ContactForm } from './components/ContactForm.tsx';
import { DuplicateModal } from './components/DuplicateModal.tsx';
import { Login } from './components/Login.tsx';
import { Navigation } from './components/Navigation.tsx';
import { WhatsAppExchangeModal } from './components/WhatsAppExchangeModal.tsx';
import { History } from './pages/History.tsx';
import { MyCard } from './pages/MyCard.tsx';
import { Scanner } from './pages/Scanner.tsx';
import { Settings } from './pages/Settings.tsx';
import {
  getCurrentSession,
  onAuthStateChange,
  signOut,
} from './services/authService.ts';
import {
  createContactInSupabase,
  deleteContactFromSupabase,
  listContactsFromSupabase,
  replaceContactImageInSupabase,
  updateContactInSupabase,
} from './services/contactService.ts';
import {
  deleteContact,
  getAllContacts,
  updateContact,
} from './services/databaseService.ts';
import { findDuplicates } from './services/duplicateService.ts';
import { loadMyCard } from './services/myCardService.ts';
import { loadSettings, saveSettings } from './services/settingsService.ts';
import { isSupabaseConfigured } from './services/supabaseClient.ts';
import type { Session } from '@supabase/supabase-js';
import type {
  AppPage,
  AppSettings,
  Contact,
  ContactDraft,
  DuplicateMatch,
  MyCardProfile,
} from './types/contact.ts';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface BannerState {
  message: string;
  type: 'info' | 'success' | 'warning' | 'error';
}

export function App() {
  const [activePage, setActivePage] = useState<AppPage>('scanner');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [myCard, setMyCard] = useState<MyCardProfile | null>(() => loadMyCard());
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showHeroChrome, setShowHeroChrome] = useState(true);

  // Supabase Auth session — hero stays visible; Login opens when user clicks Scan/Add/Vault
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [showLoginScreen, setShowLoginScreen] = useState(false);
  const [pendingPage, setPendingPage] = useState<AppPage | null>(null);

  // Two-way WhatsApp exchange states
  const [savedPromptContact, setSavedPromptContact] = useState<Contact | null>(null);
  const [exchangeContact, setExchangeContact] = useState<Contact | null>(null);
  const [pendingExchangeContact, setPendingExchangeContact] = useState<Contact | null>(null);

  // Modals for viewing / editing existing saved contacts
  const [viewingContact, setViewingContact] = useState<Contact | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [editPendingDraft, setEditPendingDraft] = useState<ContactDraft | null>(null);
  const [editDuplicates, setEditDuplicates] = useState<DuplicateMatch[]>([]);

  // PWA install prompt event
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const notify = useCallback((message: string, type: BannerState['type']) => {
    setBanner({ message, type });
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    void getCurrentSession()
      .then((s) => {
        if (active) setSession(s);
      })
      .catch(() => {
        if (active) setSession(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });

    const unsubscribe = onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshContacts = useCallback(async () => {
    if (isSupabaseConfigured && !userId) {
      setContacts([]);
      setIsLoading(false);
      return;
    }
    try {
      const list = isSupabaseConfigured
        ? await listContactsFromSupabase()
        : await getAllContacts();
      setContacts(list);
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Failed to load contacts.',
        'error',
      );
    } finally {
      setIsLoading(false);
    }
  }, [notify, userId]);

  useEffect(() => {
    if (!authReady) return;
    void refreshContacts();
  }, [authReady, refreshContacts]);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const result = await installPrompt.userChoice;
    if (result.outcome === 'accepted') {
      notify('CardVault installed on your device!', 'success');
    }
    setInstallPrompt(null);
  };

  const handleSettingsChange = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      setViewingContact(null);
      setEditingContact(null);
      setExchangeContact(null);
      setContacts([]);
      notify('Signed out.', 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not sign out.', 'error');
    }
  };

  const handleDeleteContact = async (contact: Contact) => {
    const label = contact.name || contact.company || 'this contact';
    const confirmed = window.confirm(`Delete "${label}" from CardVault? This cannot be undone.`);
    if (!confirmed) return;

    try {
      if (isSupabaseConfigured && userId) {
        await deleteContactFromSupabase(contact);
      } else {
        await deleteContact(contact.id);
      }
      if (viewingContact?.id === contact.id) setViewingContact(null);
      if (editingContact?.id === contact.id) setEditingContact(null);
      await refreshContacts();
      notify(`Deleted "${label}".`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete contact.', 'error');
    }
  };

  const handleReplaceImage = async (
    contact: Contact,
    side: 'front' | 'back',
    dataUrl: string,
  ) => {
    if (!userId) return;
    const updated = await replaceContactImageInSupabase(userId, contact, side, dataUrl);
    setViewingContact(updated);
    await refreshContacts();
    notify(`Updated ${side} visiting card image.`, 'success');
  };

  const handleSaveEditedContact = async (draft: ContactDraft) => {
    if (!editingContact) return;
    const matches = findDuplicates(draft, contacts, editingContact.id);
    if (matches.length > 0) {
      setEditPendingDraft(draft);
      setEditDuplicates(matches);
      return;
    }
    try {
      if (isSupabaseConfigured && userId) {
        await updateContactInSupabase(editingContact.id, draft);
      } else {
        await updateContact(editingContact.id, draft);
      }
      setEditingContact(null);
      await refreshContacts();
      notify('Contact updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update contact.', 'error');
    }
  };

  const needsAuth = isSupabaseConfigured && !session;

  const navigateWithAuth = (page: AppPage) => {
    if (needsAuth && page !== 'scanner') {
      setPendingPage(page);
      setShowLoginScreen(true);
      return;
    }
    setActivePage(page);
  };

  // Show Login screen ONLY when the user clicks Scan / Add Card / Vault / Sign In
  if (needsAuth && showLoginScreen) {
    return (
      <Login
        onBack={() => {
          setShowLoginScreen(false);
          setPendingPage(null);
        }}
        onSignedIn={() => {
          setShowLoginScreen(false);
          if (pendingPage) {
            setActivePage(pendingPage);
            setPendingPage(null);
          }
          void refreshContacts();
        }}
      />
    );
  }

  const isHeroFullscreen = activePage === 'scanner' && showHeroChrome && !isLoading;

  return (
    <div className="app-shell">
      {!isHeroFullscreen && (
        <header className="app-header">
          <div className="app-header-inner">
            <button
              type="button"
              className="brand"
              style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
              onClick={() => setActivePage('scanner')}
            >
              <span className="brand-mark" aria-hidden="true">
                <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor">
                  <path d="M2 0h4v18H2zM7 9c3-1 5-4 6-9h3c-1 5-3 8-6 9 3 1 5 4 6 9h-3c-1-5-3-8-6-9z" />
                </svg>
              </span>
              <span>CardVault</span>
            </button>
            <span className="brand-badge">Local &amp; Private</span>
          </div>
        </header>
      )}

      <main className={isHeroFullscreen ? '' : 'app-main'}>
        {banner && (
          <div
            className={`status-banner ${banner.type} ${isHeroFullscreen ? 'hero-toast' : ''}`}
            role="alert"
          >
            <span>{banner.message}</span>
            <button
              type="button"
              className="banner-close"
              onClick={() => setBanner(null)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="card empty-state">
            <p className="muted" style={{ margin: 0 }}>
              Loading your local vault…
            </p>
          </div>
        ) : (
          <>
            {activePage === 'scanner' && (
              <Scanner
                contacts={contacts}
                settings={settings}
                canInstall={Boolean(installPrompt)}
                onInstallApp={() => void handleInstallApp()}
                onContactsChanged={refreshContacts}
                onOpenContact={setViewingContact}
                onEditContact={setEditingContact}
                onDeleteContact={handleDeleteContact}
                onNotify={notify}
                onGoToHistory={() => navigateWithAuth('history')}
                onGoToMyCard={() => navigateWithAuth('my-card')}
                onGoToSettings={() => navigateWithAuth('settings')}
                needsAuth={needsAuth}
                onRequireAuth={() => {
                  setPendingPage(null);
                  setShowLoginScreen(true);
                }}
                onContactSaved={(saved) => {
                  setSavedPromptContact(saved);
                  notify(`Saved "${saved.name || saved.company || 'Contact'}".`, 'success');
                }}
                onSaveContact={
                  isSupabaseConfigured && userId
                    ? (draft, images) => createContactInSupabase(userId, draft, images)
                    : undefined
                }
                onUpdateContact={
                  isSupabaseConfigured && userId
                    ? async (id, draft, images) => {
                        let updated = await updateContactInSupabase(id, draft);
                        if (images.frontDataUrl) {
                          updated = await replaceContactImageInSupabase(
                            userId,
                            updated,
                            'front',
                            images.frontDataUrl,
                          );
                        }
                        if (images.backDataUrl) {
                          updated = await replaceContactImageInSupabase(
                            userId,
                            updated,
                            'back',
                            images.backDataUrl,
                          );
                        }
                        return updated;
                      }
                    : undefined
                }
                onHeroVisibilityChange={setShowHeroChrome}
              />
            )}

            {activePage === 'history' && (
              <History
                contacts={contacts}
                onViewContact={setViewingContact}
                onEditContact={setEditingContact}
                onDeleteContact={handleDeleteContact}
                onGoToScanner={() => setActivePage('scanner')}
                onNotify={notify}
              />
            )}

            {activePage === 'my-card' && (
              <MyCard
                profile={myCard}
                pendingRecipientName={
                  pendingExchangeContact ? pendingExchangeContact.name.trim() || null : null
                }
                onProfileSaved={(saved) => {
                  setMyCard(saved);
                  if (pendingExchangeContact) {
                    const target = pendingExchangeContact;
                    setPendingExchangeContact(null);
                    setExchangeContact(target);
                  }
                }}
                onProfileDeleted={() => setMyCard(null)}
                onCancelPendingReturn={() => setPendingExchangeContact(null)}
                onNotify={notify}
              />
            )}

            {activePage === 'settings' && (
              <Settings
                settings={settings}
                contacts={contacts}
                canInstall={Boolean(installPrompt)}
                userEmail={session?.user?.email ?? null}
                userId={userId}
                onSignOut={isSupabaseConfigured ? handleSignOut : undefined}
                onInstallApp={() => void handleInstallApp()}
                onSettingsChange={handleSettingsChange}
                onContactsChanged={refreshContacts}
                onNotify={notify}
              />
            )}
          </>
        )}
      </main>

      {!isHeroFullscreen && (
        <Navigation
          activePage={activePage}
          contactCount={contacts.length}
          onNavigate={navigateWithAuth}
        />
      )}

      {/* Contact Details Modal */}
      {viewingContact && (
        <ContactDetail
          contact={viewingContact}
          canReplaceImages={Boolean(isSupabaseConfigured && userId)}
          onReplaceImage={handleReplaceImage}
          onClose={() => setViewingContact(null)}
          onEdit={(c) => {
            setViewingContact(null);
            setEditingContact(c);
          }}
          onDelete={(c) => void handleDeleteContact(c)}
          onSendMyCard={(c) => {
            setViewingContact(null);
            setExchangeContact(c);
          }}
        />
      )}

      {/* Post-save prompt: offer instant Two-Way WhatsApp Exchange */}
      {savedPromptContact && !exchangeContact && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="saved-prompt-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSavedPromptContact(null);
          }}
        >
          <div className="modal-panel">
            <div className="modal-header">
              <div>
                <h2 id="saved-prompt-title" className="modal-title">
                  Contact Saved
                </h2>
                <p className="muted" style={{ margin: '4px 0 0' }}>
                  {savedPromptContact.name.trim() ? (
                    <>
                      <strong>{savedPromptContact.name.trim()}</strong> is saved locally. Share
                      your own visiting card on WhatsApp?
                    </>
                  ) : (
                    'Contact is saved locally. Share your own visiting card on WhatsApp?'
                  )}
                </p>
              </div>
              <button
                type="button"
                className="banner-close"
                onClick={() => setSavedPromptContact(null)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
            <div className="btn-stack">
              <button
                type="button"
                className="btn btn-primary btn-block"
                onClick={() => {
                  const target = savedPromptContact;
                  setSavedPromptContact(null);
                  setExchangeContact(target);
                }}
              >
                Send My Card on WhatsApp
              </button>
              <button
                type="button"
                className="btn btn-outline btn-block"
                onClick={() => setSavedPromptContact(null)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Two-Way WhatsApp Visiting Card Exchange Modal */}
      {exchangeContact && (
        <WhatsAppExchangeModal
          recipient={exchangeContact}
          myCard={myCard}
          onClose={() => setExchangeContact(null)}
          onCreateMyCard={() => {
            setPendingExchangeContact(exchangeContact);
            setExchangeContact(null);
            setActivePage('my-card');
          }}
          onNotify={notify}
        />
      )}

      {/* Edit Saved Contact Modal */}
      {editingContact && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Edit contact"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingContact(null);
          }}
        >
          <div className="modal-panel" style={{ maxWidth: 640 }}>
            <ContactForm
              initialDraft={{
                name: editingContact.name,
                designation: editingContact.designation,
                company: editingContact.company,
                industry: editingContact.industry ?? '',
                mobile: editingContact.mobile,
                officePhone: editingContact.officePhone,
                email: editingContact.email,
                website: editingContact.website,
                linkedin: editingContact.linkedin ?? '',
                socialLinks: editingContact.socialLinks ?? '',
                address: editingContact.address,
                pinCode: editingContact.pinCode,
                notes: editingContact.notes,
                eventTag: editingContact.eventTag,
                followUpDate: editingContact.followUpDate ?? '',
                rawOcrText: editingContact.rawOcrText,
                ocrEngine: editingContact.ocrEngine,
              }}
              submitLabel="Save Changes"
              onSubmit={(draft) => void handleSaveEditedContact(draft)}
              onCancel={() => setEditingContact(null)}
            />
          </div>
        </div>
      )}

      {/* Duplicate Check During Edit */}
      {editDuplicates.length > 0 && editingContact && editPendingDraft && (
        <DuplicateModal
          matches={editDuplicates}
          onUpdateExisting={async (existingId) => {
            if (isSupabaseConfigured && userId) {
              await updateContactInSupabase(existingId, editPendingDraft);
            } else {
              await updateContact(existingId, editPendingDraft);
            }
            setEditDuplicates([]);
            setEditPendingDraft(null);
            setEditingContact(null);
            await refreshContacts();
            notify('Matched contact updated.', 'success');
          }}
          onSaveSeparately={async () => {
            if (isSupabaseConfigured && userId) {
              await updateContactInSupabase(editingContact.id, editPendingDraft);
            } else {
              await updateContact(editingContact.id, editPendingDraft);
            }
            setEditDuplicates([]);
            setEditPendingDraft(null);
            setEditingContact(null);
            await refreshContacts();
            notify('Changes saved.', 'success');
          }}
          onCancel={() => {
            setEditDuplicates([]);
            setEditPendingDraft(null);
          }}
        />
      )}
    </div>
  );
}
export default App;
