import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { ApiError } from './errors';

let cachedAdmin: SupabaseClient | null = null;
let cachedAnon: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.SUPABASE_ANON_KEY);
}

/**
 * Anon (public) client. Used only for auth operations that are safe to expose
 * (register, login, refresh, password reset); never for data access.
 */
export function getSupabaseAnon(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  }
  cachedAnon ??= createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  return cachedAnon;
}

/**
 * Service-role client. Server-side only: bypasses RLS, must never be exposed
 * to the frontend or returned from any endpoint.
 */
export function getSupabaseAdmin(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new ApiError(
      503,
      'SUPABASE_NOT_CONFIGURED',
      'Supabase credentials are not configured on this environment'
    );
  }
  cachedAdmin ??= createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  return cachedAdmin;
}
