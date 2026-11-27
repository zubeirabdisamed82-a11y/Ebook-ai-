import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

/**
 * Lazily returns a Supabase browser client for public database/storage access only.
 * Authentication is handled exclusively by Clerk.
 * Never reads or accepts SUPABASE_SERVICE_ROLE_KEY in frontend code.
 */
export function getSupabaseBrowserClient(
  supabaseUrl?: string | null,
  supabaseAnonKey?: string | null,
): SupabaseClient | null {
  const envUrl =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : undefined;
  const envAnonKey =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_ANON_KEY : undefined;

  const resolvedUrl = (supabaseUrl || envUrl || '').trim();
  const resolvedAnonKey = (supabaseAnonKey || envAnonKey || '').trim();
  if (!resolvedUrl || !resolvedAnonKey) return null;

  const sig = `${resolvedUrl}::${resolvedAnonKey}`;
  if (cachedClient && cachedKey === sig) {
    return cachedClient;
  }
  cachedClient = createClient(resolvedUrl, resolvedAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedKey = sig;
  return cachedClient;
}
