"use client";

// ShopUg — Glue for the Android / iPhone app. Does nothing in a normal browser.
//  • Finishes Google sign-in when the system browser sends the person back to the app
//  • Android back button goes back a screen (and closes the app from the home screen)
//  • Status bar colours and native splash screen hand-off

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { isNativeApp, nativePlatform, NATIVE_AUTH_CALLBACK } from "@/lib/native";

export function NativeAppBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!isNativeApp()) return;
    document.documentElement.classList.add("native-app");

    const removers: (() => void)[] = [];
    let cancelled = false;

    (async () => {
      const [{ App }, { Browser }, { SplashScreen }, { StatusBar, Style }] = await Promise.all([
        import("@capacitor/app"),
        import("@capacitor/browser"),
        import("@capacitor/splash-screen"),
        import("@capacitor/status-bar"),
      ]);
      if (cancelled) return;

      SplashScreen.hide().catch(() => {});
      StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      if (nativePlatform() === "android") StatusBar.setBackgroundColor({ color: "#ffffff" }).catch(() => {});

      // Google sign-in comes back as ug.shopug.app://auth-callback?next=/settings#access_token=…
      const finishSignIn = async (url: string) => {
        if (!url.startsWith(NATIVE_AUTH_CALLBACK)) return;
        Browser.close().catch(() => {});
        const parsed = new URL(url);
        const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
        // Tokens arrive in the #fragment (direct from Supabase) or the ?query (via shopug.app/app-return)
        const access_token = hash.get("access_token") || parsed.searchParams.get("access_token");
        const refresh_token = hash.get("refresh_token") || parsed.searchParams.get("refresh_token");
        const code = parsed.searchParams.get("code");
        const supabase = createClient();
        if (access_token && refresh_token) await supabase.auth.setSession({ access_token, refresh_token });
        else if (code) await supabase.auth.exchangeCodeForSession(code).catch(() => {});
        const next = parsed.searchParams.get("next") || "/settings";
        router.replace(next.startsWith("/") && !next.startsWith("//") ? next : "/settings");
      };
      const urlListener = await App.addListener("appUrlOpen", ({ url }) => void finishSignIn(url));
      removers.push(() => urlListener.remove());
      // The phone may have closed the app while the browser was open: then the link starts the app
      const launch = await App.getLaunchUrl().catch(() => undefined);
      if (launch?.url) void finishSignIn(launch.url);

      const backListener = await App.addListener("backButton", ({ canGoBack }) => {
        if (canGoBack && window.location.pathname !== "/") window.history.back();
        else App.exitApp();
      });
      removers.push(() => backListener.remove());
    })().catch(() => {});

    return () => {
      cancelled = true;
      removers.forEach((r) => r());
    };
  }, [router]);

  return null;
}
