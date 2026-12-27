import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Frontend Supabase client initialized with Vite environment variables.
 *
 * SECURITY:
 * - Only use the Project URL and Publishable (anon) key here.
 * - Never place a service_role key, secret key, or database password in frontend code.
 * - Actual data protection is enforced by PostgreSQL Row Level Security (RLS)
 *   and private Storage bucket policies (see supabase/schema.sql & storage-policies.sql).
 */

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const supabasePublishableKey =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export function requireSupabase(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env.local and restart the dev server.',
    );
  }
  return supabase;
}
