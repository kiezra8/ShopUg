"use client";

// ShopUg — Cookie consent + "Install the app" prompt (one at a time, never on chat/admin/rider screens)

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Cookie, Download, Share, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { isNativeApp } from "@/lib/native";
import { getConsent, setConsent, syncPreferencesFromServer, PREFS_CHANGED_EVENT, ConsentChoice } from "@/lib/personalization";

const INSTALL_DISMISSED_KEY = "ugm_install_dismissed_at";
const INSTALL_SNOOZE_MS = 7 * 86400000; // ask again after a week

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  return /iphone|ipad|ipod/i.test(ua) && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
}

export function BottomPrompts() {
  const pathname = usePathname() || "/";
  const { user } = useAuth();
  const [consent, setConsentState] = useState<ConsentChoice | null | undefined>(undefined);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [installDismissed, setInstallDismissed] = useState(true);

  // Read the saved cookie choice
  useEffect(() => {
    const read = () => setConsentState(getConsent());
    read();
    window.addEventListener(PREFS_CHANGED_EVENT, read);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, read);
  }, []);

  // Signed in + accepted: save the choice on the account and load preferences from other devices
  useEffect(() => {
    if (!user?.id || consent !== "accepted") return;
    syncPreferencesFromServer().catch(() => {});
  }, [user?.id, consent]);

  // Install prompt (Android / desktop Chrome & Edge) and the iPhone "Add to Home Screen" hint
  useEffect(() => {
    if (isStandalone() || isNativeApp()) return;
    let dismissedAt = 0;
    try {
      dismissedAt = Number(localStorage.getItem(INSTALL_DISMISSED_KEY) || 0);
    } catch {
      // ignore
    }
    setInstallDismissed(Date.now() - dismissedAt < INSTALL_SNOOZE_MS);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setShowIosHint(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (isIosSafari()) setShowIosHint(true);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const hidden = /^\/(chat|admin|rider|track|app-return)/.test(pathname);
  if (hidden || consent === undefined) return null;

  const dismissInstall = () => {
    setInstallDismissed(true);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  const card = "fixed bottom-20 md:bottom-4 inset-x-3 sm:inset-x-auto sm:left-4 sm:w-96 z-[85] bg-white border border-gray-200 rounded-2xl shadow-2xl p-4";

  // 1) Cookie consent first
  if (consent === null) {
    return (
      <div className={card} role="dialog" aria-label="Cookies">
        <div className="flex items-start gap-3">
          <Cookie size={22} className="text-amber-700 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm font-black text-gray-900">Can we remember what you like?</p>
            <p className="text-xs text-gray-600 mt-1">
              With your permission we use cookies to remember the products and categories you look at, so we can recommend
              Ugandan products you&apos;ll love.
            </p>
            <div className="flex gap-2 mt-3">
              <button onClick={() => setConsent("accepted")} className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black rounded-lg">
                Accept
              </button>
              <button onClick={() => setConsent("declined")} className="flex-1 py-2 border border-gray-300 text-gray-700 text-xs font-bold rounded-lg hover:bg-gray-50">
                No thanks
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2) Then invite customers to install the app
  if (installDismissed || (!installEvent && !showIosHint)) return null;

  return (
    <div className={card} role="dialog" aria-label="Install the app">
      <div className="flex items-start gap-3">
        <Image src="/icon-192.png" alt="" width={44} height={44} className="w-11 h-11 rounded-xl shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-gray-900">Get the ShopUg app</p>
          {installEvent ? (
            <p className="text-xs text-gray-600 mt-0.5">Install it on your phone for faster shopping and order alerts.</p>
          ) : (
            <p className="text-xs text-gray-600 mt-0.5 flex flex-wrap items-center gap-1">
              Tap <Share size={13} className="inline" /> <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
            </p>
          )}
          {installEvent && (
            <button
              onClick={async () => {
                await installEvent.prompt();
                const choice = await installEvent.userChoice.catch(() => null);
                setInstallEvent(null);
                if (choice?.outcome !== "accepted") dismissInstall();
              }}
              className="mt-2.5 inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-black rounded-lg"
            >
              <Download size={14} /> Install app
            </button>
          )}
        </div>
        <button onClick={dismissInstall} className="p-1 text-gray-400 hover:text-gray-700" aria-label="Not now">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
