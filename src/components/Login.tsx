import { useState, type FormEvent } from 'react';
import { signInWithPassword, signUpWithEmail } from '../services/authService.ts';

interface LoginProps {
  onSignedIn: () => void;
  onBack?: () => void;
}

/**
 * Clean email + password Sign In / Create Account screen.
 * Each user's contacts and card images are isolated via Supabase RLS.
 */
export function Login({ onSignedIn, onBack }: LoginProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }

    if (mode === 'signup' && password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'signup') {
        const res = await signUpWithEmail(email, password);
        if (res.session) {
          onSignedIn();
        } else {
          setNotice('Account created! Check your email to confirm, then sign in.');
          setMode('signin');
        }
      } else {
        await signInWithPassword(email, password);
        onSignedIn();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : mode === 'signup'
            ? 'Could not create account.'
            : 'Sign-in failed. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (next: 'signin' | 'signup') => {
    setMode(next);
    setError(null);
    setNotice(null);
  };

  return (
    <div className="login-shell">
      <form className="card login-card" onSubmit={(e) => void handleSubmit(e)}>
        <div className="brand" style={{ justifyContent: 'center', marginBottom: 14 }}>
          <span className="brand-mark" aria-hidden="true">
            <svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor">
              <path d="M2 0h4v18H2zM7 9c3-1 5-4 6-9h3c-1 5-3 8-6 9 3 1 5 4 6 9h-3c-1-5-3-8-6-9z" />
            </svg>
          </span>
          <span>CardVault</span>
        </div>

        <h1 className="card-title" style={{ textAlign: 'center' }}>
          {mode === 'signin' ? 'Sign In' : 'Create Account'}
        </h1>
        <p className="card-subtitle" style={{ textAlign: 'center' }}>
          {mode === 'signin'
            ? 'Access your saved cards from any device.'
            : 'Your contacts stay private to your own account.'}
        </p>

        {error && (
          <div className="status-banner error">
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="status-banner success">
            <span>{notice}</span>
          </div>
        )}

        <div className="field-group" style={{ marginBottom: 12 }}>
          <label className="field-label" htmlFor="login-email">
            Email
          </label>
          <input
            id="login-email"
            type="email"
            className="input"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            disabled={isSubmitting}
          />
        </div>

        <div className="field-group" style={{ marginBottom: 16 }}>
          <label className="field-label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            className="input"
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'signup' ? 'At least 6 characters' : '••••••••'}
            disabled={isSubmitting}
          />
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={isSubmitting}>
          {isSubmitting
            ? mode === 'signin'
              ? 'Signing in…'
              : 'Creating account…'
            : mode === 'signin'
              ? 'Sign In'
              : 'Create Account'}
        </button>

        <div style={{ textAlign: 'center', marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'center' }}>
          {mode === 'signin' ? (
            <button
              type="button"
              className="btn-link"
              onClick={() => switchMode('signup')}
              disabled={isSubmitting}
            >
              New user? Create an account
            </button>
          ) : (
            <button
              type="button"
              className="btn-link"
              onClick={() => switchMode('signin')}
              disabled={isSubmitting}
            >
              Already have an account? Sign in
            </button>
          )}
          {onBack && (
            <button
              type="button"
              className="btn-link"
              style={{ color: '#7b7b7b', fontSize: '0.84rem' }}
              onClick={onBack}
              disabled={isSubmitting}
            >
              ← Back to home
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
