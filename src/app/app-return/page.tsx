"use client";

// ShopUg — Google sign-in for the phone app comes back here (in the phone's browser), and this page
// hands the login straight to the app through its link ug.shopug.app://auth-callback.
// The browser itself is NOT signed in (see detectSessionInUrl in lib/supabase/client.ts), so
// people never end up stuck on the website.

import { useEffect, useState } from "react";
import { APP_SCHEME } from "@/lib/native";
import { BrandWordmark } from "@/components/layout/BrandWordmark";

const ANDROID_PACKAGE = "com.shopug.myapp";

export default function AppReturnPage() {
  const [links, setLinks] = useState<{ scheme: string; intent: string } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search);
    const out = new URLSearchParams();
    const next = query.get("next");
    if (next && next.startsWith("/") && !next.startsWith("//")) out.set("next", next);
    for (const key of ["access_token", "refresh_token", "expires_in", "token_type"]) {
      const v = hash.get(key) || query.get(key);
      if (v) out.set(key, v);
    }
    const code = query.get("code");
    if (code) out.set("code", code);
    if (!out.get("access_token") && !code) {
      setFailed(true);
      return;
    }
    // Remove the login from the address bar and browser history
    window.history.replaceState(null, "", "/app-return");

    const qs = out.toString();
    const scheme = `${APP_SCHEME}://auth-callback?${qs}`;
    const intent = `intent://auth-callback?${qs}#Intent;scheme=${APP_SCHEME};package=${ANDROID_PACKAGE};end`;
    setLinks({ scheme, intent });
    window.location.href = /android/i.test(navigator.userAgent) ? intent : scheme;
  }, []);

  const isAndroid = typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);

  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center p-6 text-center bg-white">
      <BrandWordmark className="text-3xl" />
      {failed ? (
        <>
          <p className="mt-4 text-sm text-gray-700">Sign-in didn&apos;t finish. Go back to the ShopUg app and try again.</p>
          <a href={`${APP_SCHEME}://auth-callback`} className="mt-5 px-6 py-3 rounded-xl bg-emerald-700 text-white text-sm font-black">
            Open the ShopUg app
          </a>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm font-bold text-gray-900">You&apos;re signed in.</p>
          <p className="mt-1 text-sm text-gray-600">Returning you to the ShopUg app…</p>
          {links && (
            <a
              href={isAndroid ? links.intent : links.scheme}
              className="mt-6 px-6 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-black"
            >
              Open the ShopUg app
            </a>
          )}
          <p className="mt-3 text-[11px] text-gray-400">If the app doesn&apos;t open by itself, tap the button.</p>
        </>
      )}
    </main>
  );
}
