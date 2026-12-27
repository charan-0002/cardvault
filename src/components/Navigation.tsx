import type { AppPage } from '../types/contact.ts';

interface NavigationProps {
  activePage: AppPage;
  contactCount: number;
  onNavigate: (page: AppPage) => void;
}

export function Navigation({ activePage, contactCount, onNavigate }: NavigationProps) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      <div className="bottom-nav-inner">
        <button
          type="button"
          className={`nav-item ${activePage === 'scanner' ? 'active' : ''}`}
          onClick={() => onNavigate('scanner')}
          aria-current={activePage === 'scanner' ? 'page' : undefined}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7V5a2 2 0 0 1 2-2h2" />
            <path d="M16 3h2a2 2 0 0 1 2 2v2" />
            <path d="M20 17v2a2 2 0 0 1-2 2h-2" />
            <path d="M8 21H6a2 2 0 0 1-2-2v-2" />
            <rect x="7" y="8" width="10" height="8" rx="1.5" />
          </svg>
          <span>Scanner</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activePage === 'history' ? 'active' : ''}`}
          onClick={() => onNavigate('history')}
          aria-current={activePage === 'history' ? 'page' : undefined}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          {contactCount > 0 && (
            <span className="nav-badge" aria-label={`${contactCount} saved contacts`}>
              {contactCount > 99 ? '99+' : contactCount}
            </span>
          )}
          <span>History</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activePage === 'my-card' ? 'active' : ''}`}
          onClick={() => onNavigate('my-card')}
          aria-current={activePage === 'my-card' ? 'page' : undefined}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <circle cx="8" cy="12" r="2.2" />
            <path d="M13 10h5" />
            <path d="M13 14h4" />
          </svg>
          <span>My Card</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activePage === 'settings' ? 'active' : ''}`}
          onClick={() => onNavigate('settings')}
          aria-current={activePage === 'settings' ? 'page' : undefined}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z" />
          </svg>
          <span>Settings</span>
        </button>
      </div>
    </nav>
  );
}
