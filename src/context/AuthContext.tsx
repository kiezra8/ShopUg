"use client";

// ShopUg — Authentication backed by Supabase Auth.
// The user's role comes from public.profiles (set by the database: only the configured
// admin email gets 'admin'). There are no sellers — the admin manages every product.
// The admin can switch between Admin and Customer view in the header.

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { UserProfile, UserRole } from "@/types/marketplace";
import { createClient } from "@/lib/supabase/client";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import { isNativeApp } from "@/lib/native";
import { SITE_URL } from "@/lib/site";

interface SignUpInput {
  email: string;
  password: string;
  full_name: string;
  phone?: string;
}

interface AuthResult {
  error: string | null;
  /** Sign-up succeeded but the user must confirm their email first */
  needsConfirmation?: boolean;
}

interface AuthContextType {
  user: UserProfile | null;
  role: UserRole;
  switchRole: (role: UserRole) => void;
  logout: () => Promise<void>;
  isAuthenticated: boolean;
  /** True only for the platform administrator account */
  isAdmin: boolean;
  /** True until the stored session has been checked */
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AuthResult>;
  signUp: (input: SignUpInput) => Promise<AuthResult>;
  /** Sends the person to Google; they come back signed in to `redirectTo` (default: Account) */
  signInWithGoogle: (redirectTo?: string) => Promise<AuthResult>;
  updateProfile: (patch: Partial<Pick<UserProfile, "full_name" | "phone" | "payment_method" | "payment_phone">>) => Promise<AuthResult>;
  /** Permanently deletes the signed-in person's account and everything linked to it */
  deleteAccount: () => Promise<AuthResult>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const MODE_STORAGE_KEY = "miu_role_mode";
// Last known account details, so screens (like chat) open instantly instead of waiting on the network
const PROFILE_CACHE_KEY = "ugmade-profile";

function readCachedProfile(id: string): UserProfile | null {
  try {
    const cached = JSON.parse(localStorage.getItem(PROFILE_CACHE_KEY) || "null");
    return cached && cached.id === id ? (cached as UserProfile) : null;
  } catch {
    return null;
  }
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login")) return "Wrong email or password.";
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox for the link we sent.";
  if (m.includes("already registered") || m.includes("already been registered")) return "An account with this email already exists. Sign in instead.";
  if (m.includes("password")) return message;
  if (m.includes("fetch")) return "Can't reach the server. Check your internet connection.";
  return message;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<UserRole>("customer");
  // Id of the signed-in person, to ignore auth events that don't change who is signed in
  const currentIdRef = React.useRef<string | null>(null);
  useEffect(() => {
    currentIdRef.current = user?.id ?? null;
  }, [user?.id]);

  /** Admin lands in admin view unless they last chose customer view */
  const applyMode = useCallback((profile: UserProfile) => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(MODE_STORAGE_KEY);
    } catch {
      // ignore
    }
    setMode(profile.role === "admin" && saved !== "customer" ? "admin" : "customer");
  }, []);

  const loadProfile = useCallback(
    async (authUser: User | null) => {
      if (!authUser) {
        setUser(null);
        try {
          localStorage.removeItem(PROFILE_CACHE_KEY);
        } catch {
          // ignore
        }
        return;
      }
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, phone, role, payment_method, payment_phone, created_at")
        .eq("id", authUser.id)
        .maybeSingle();
      if (error) {
        // Offline / temporary failure: keep the saved details rather than guessing the role
        const cached = readCachedProfile(authUser.id);
        if (cached) {
          setUser(cached);
          applyMode(cached);
          return;
        }
      }

      const profile: UserProfile = {
        id: authUser.id,
        email: data?.email || authUser.email || "",
        full_name: data?.full_name || (authUser.user_metadata?.full_name as string) || (authUser.email || "").split("@")[0],
        phone: data?.phone || (authUser.user_metadata?.phone as string) || "",
        role: (data?.role as UserRole) || "customer",
        payment_method: data?.payment_method || undefined,
        payment_phone: data?.payment_phone || undefined,
        created_at: data?.created_at || authUser.created_at,
      };
      setUser(profile);
      applyMode(profile);
      try {
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(profile));
      } catch {
        // ignore
      }
    },
    [supabase, applyMode]
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      const authUser = data.session?.user ?? null;
      const cached = authUser ? readCachedProfile(authUser.id) : null;
      if (cached) {
        // Show the app right away with the saved details, refresh them quietly
        setUser(cached);
        applyMode(cached);
        setLoading(false);
        loadProfile(authUser).catch(() => {});
        return;
      }
      await loadProfile(authUser).catch(() => {});
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Token renewals and "signed in again" events (fired when returning to the app) are for the
      // same person — reloading then would redraw every screen and reconnect the live chat.
      const sameUser = (session?.user?.id ?? null) === currentIdRef.current;
      if (event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION" || (event === "SIGNED_IN" && sameUser)) return;
      // Defer DB calls out of the auth callback (recommended by supabase-js)
      setTimeout(() => loadProfile(session?.user ?? null), 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [supabase, loadProfile, applyMode]);

  // Ask the browser to keep this site's saved data (including the login) permanently,
  // so the phone doesn't clear it to free up space — people stay signed in.
  useEffect(() => {
    if (!user?.id || typeof navigator === "undefined" || !navigator.storage?.persist) return;
    navigator.storage
      .persisted()
      .then((already) => (already ? true : navigator.storage.persist()))
      .catch(() => {});
  }, [user?.id]);

  const isAdmin = user?.role === "admin";

  const switchRole = (newRole: UserRole) => {
    if (newRole === "admin" && !isAdmin) return;
    setMode(newRole);
    try {
      localStorage.setItem(MODE_STORAGE_KEY, newRole);
    } catch {
      // ignore
    }
  };

  const signIn = async (email: string, password: string): Promise<AuthResult> => {
    // Boda riders sign in with the short login the admin gave them (e.g. "john256")
    let login = email.trim().toLowerCase();
    if (login && !login.includes("@")) login = `${login}@riders.ugmade.app`;
    const { data, error } = await supabase.auth.signInWithPassword({ email: login, password });
    if (error) return { error: friendlyError(error.message) };
    await loadProfile(data.user);
    return { error: null };
  };

  const signInWithGoogle = async (redirectTo?: string): Promise<AuthResult> => {
    // Check Google sign-in is switched on in Supabase first — otherwise the person would land on an error page
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: SUPABASE_ANON_KEY } });
      const settings = await res.json();
      if (!settings?.external?.google) {
        return { error: "Google sign-in isn't switched on yet. Please use your email for now." };
      }
    } catch {
      return { error: "Can't reach the server. Check your internet connection." };
    }
    const back = redirectTo && redirectTo.startsWith("/") && !redirectTo.startsWith("//") ? redirectTo : "/settings";

    // Inside the Android / iPhone app: Google refuses sign-in inside an app's web view, so open the
    // system browser. Google returns to shopug.app/app-return, which hands the login to the app
    // through its link (handled in NativeAppBridge) — the browser itself is never signed in.
    if (isNativeApp()) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${SITE_URL}/app-return?next=${encodeURIComponent(back)}`,
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" },
        },
      });
      if (error || !data?.url) return { error: friendlyError(error?.message || "Couldn't start Google sign-in.") };
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url: data.url, presentationStyle: "popover" });
      return { error: null };
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}${back}`, queryParams: { prompt: "select_account" } },
    });
    if (error) return { error: friendlyError(error.message) };
    return { error: null };
  };

  const signUp = async ({ email, password, full_name, phone }: SignUpInput): Promise<AuthResult> => {
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { full_name: full_name.trim(), phone: phone?.trim() || null },
        emailRedirectTo: typeof window !== "undefined" ? `${window.location.origin}/settings` : undefined,
      },
    });
    if (error) return { error: friendlyError(error.message) };
    // Supabase returns a user with no identities when the email is already registered
    if (data.user && data.user.identities && data.user.identities.length === 0) {
      return { error: "An account with this email already exists. Sign in instead." };
    }
    if (!data.session) return { error: null, needsConfirmation: true };
    await loadProfile(data.user);
    return { error: null };
  };

  const updateProfile: AuthContextType["updateProfile"] = async (patch) => {
    if (!user) return { error: "Please sign in first." };
    const { error } = await supabase.from("profiles").update(patch).eq("id", user.id);
    if (error) return { error: friendlyError(error.message) };
    setUser({ ...user, ...patch });
    return { error: null };
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setMode("customer");
    try {
      localStorage.removeItem(MODE_STORAGE_KEY);
      localStorage.removeItem(PROFILE_CACHE_KEY);
      // Saved chats belong to the person who signed out
      Object.keys(localStorage)
        .filter((k) => k.startsWith("ugm_chat_"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore
    }
  };

  const deleteAccount = async (): Promise<AuthResult> => {
    if (!user) return { error: "Please sign in first." };
    const { error } = await supabase.rpc("delete_own_account");
    if (error) return { error: friendlyError(error.message) };
    await logout();
    return { error: null };
  };

  const role: UserRole = mode === "admin" && isAdmin ? "admin" : "customer";

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        switchRole,
        logout,
        isAuthenticated: !!user,
        isAdmin,
        loading,
        signIn,
        signUp,
        signInWithGoogle,
        updateProfile,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
