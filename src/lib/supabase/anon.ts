import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";

/**
 * A Supabase client with no user session, so every call runs as anon.
 * Used for the pre-sign-in lockout functions, which only anon may execute:
 * reading the request's cookies could send a leftover session and run the
 * call as authenticated instead, which would skip the lockout.
 */
export function createAnonClient() {
  const { url, key } = supabaseEnv();
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
