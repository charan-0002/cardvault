import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { requireSupabase, supabase } from './supabaseClient.ts';

/**
 * Email + password authentication using Supabase Auth.
 * Each registered user only sees their own contacts and visiting card images
 * (enforced by PostgreSQL RLS and private Storage folder policies).
 */

export async function getCurrentSession(): Promise<Session | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new Error(`Could not check login session: ${error.message}`);
  return data.session;
}

export async function getCurrentUser(): Promise<User | null> {
  const session = await getCurrentSession();
  return session?.user ?? null;
}

export function onAuthStateChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void,
): () => void {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange(callback);
  return () => data.subscription.unsubscribe();
}

export async function signInWithPassword(email: string, password: string): Promise<Session> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    throw new Error(error.message || 'Invalid email or password.');
  }
  if (!data.session) {
    throw new Error('Sign-in did not return an active session. Please try again.');
  }
  return data.session;
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ session: Session | null; needsEmailConfirmation: boolean }> {
  const client = requireSupabase();
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
  });

  if (error) {
    throw new Error(error.message || 'Could not create account.');
  }

  return {
    session: data.session,
    needsEmailConfirmation: !data.session,
  };
}

export async function signOut(): Promise<void> {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) throw new Error(`Could not sign out: ${error.message}`);
}
