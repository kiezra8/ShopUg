import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { SUPABASE_ANON_KEY, SUPABASE_URL } from "./config";

const supabaseUrl = SUPABASE_URL;
const supabaseAnonKey = SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

/** Where the login is kept on the device */
const AUTH_STORAGE_KEY = "ugmade-auth";

let browserClient: SupabaseClient | null = null;

/**
 * One shared browser client (single auth session + realtime connection).
 * The login is saved in the device's local storage (not short-lived cookies) and refreshed
 * automatically, so people stay signed in on their phone until they choose "Sign Out".
 */
export function createClient(): SupabaseClient {
  if (!browserClient) {
    browserClient = createSupabaseClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Finishes sign-in when someone opens the email confirmation link — except on /app-return,
        // where a login meant for the phone app is passed on to the app instead of signing in the browser
        detectSessionInUrl: typeof window === "undefined" || !window.location.pathname.startsWith("/app-return"),
        storageKey: AUTH_STORAGE_KEY,
        storage: typeof window !== "undefined" ? window.localStorage : undefined,
      },
    });
  }
  return browserClient;
}
