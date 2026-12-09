import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../config/env';
import { ApiError } from './errors';

let cachedAdmin: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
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
