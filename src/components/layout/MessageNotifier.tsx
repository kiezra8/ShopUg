"use client";

// UG Made — Loud alert when a new chat message arrives.
// • Admin: every new customer message.   • Customer: every reply from UG Made support.
// Plays a loud ringtone (generated in the browser — no sound file), vibrates the phone,
// shows a banner in the app, and a system notification when the tab is in the background.
// Works on any page while the app is open (fully closed apps would need push notifications).

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MessageCircle, X, BellRing } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ChatMessage, fetchCustomerProfile, subscribeToMessages } from "@/lib/chat/chatService";

const PROMPT_DISMISSED_KEY = "miu_alerts_prompt_dismissed";

interface Alert {
  id: string;
  title: string;
  body: string;
  href: string;
}

let audioCtx: AudioContext | null = null;

function getAudio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  return audioCtx;
}

/** Loud, attention-grabbing ringtone: bursts of a bright two-tone chime (3 = full alert, 1 = short) */
function playRingtone(bursts = 3) {
  const ctx = getAudio();
  if (!ctx) return;
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  const master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(ctx.destination);

  const now = ctx.currentTime + 0.02;
  for (let burst = 0; burst < bursts; burst++) {
    [880, 1320].forEach((freq, k) => {
      const start = now + burst * 0.55 + k * 0.17;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.8, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(master);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }
}

export function MessageNotifier() {
  const router = useRouter();
  const pathname = usePathname();
  // On chat screens the typing bar is at the bottom — keep the alerts offer at the top there
  const onChat = pathname?.startsWith("/chat");
  const { user, isAdmin } = useAuth();
  const userId = user?.id ?? null;
  const [alert, setAlert] = useState<Alert | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const namesRef = useRef<Map<string, string>>(new Map());
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Browsers only allow sound after the user has tapped the page once — unlock audio then
  useEffect(() => {
    const unlock = () => {
      const ctx = getAudio();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
    };
    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // Offer system notifications once per device
  useEffect(() => {
    if (!user || typeof Notification === "undefined") return;
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY) === "1";
    } catch {
      // ignore
    }
    setShowPrompt(Notification.permission === "default" && !dismissed);
  }, [user]);

  const dismissPrompt = () => {
    setShowPrompt(false);
    try {
      localStorage.setItem(PROMPT_DISMISSED_KEY, "1");
    } catch {
      // ignore
    }
  };

  const handleIncoming = useCallback(
    async (msg: ChatMessage) => {
      if (!userId || msg.sender_id === userId) return;
      if (isAdmin ? msg.sender_role !== "customer" : msg.sender_role !== "admin") return;

      const href = isAdmin ? `/chat?c=${encodeURIComponent(msg.conversation_user_id)}` : "/chat";

      const here = window.location.pathname.replace(/\/$/, "") + window.location.search;
      const viewingThisChat =
        document.visibilityState === "visible" &&
        (isAdmin ? here === href || here === `/chat?c=${msg.conversation_user_id}` : window.location.pathname.startsWith("/chat"));
      // Already looking at this chat: the message appears on screen — play a short chime only
      if (viewingThisChat) {
        playRingtone(1);
        if ("vibrate" in navigator) navigator.vibrate?.(200);
        return;
      }

      let title = "UG Made Support";
      if (isAdmin) {
        let name = namesRef.current.get(msg.conversation_user_id);
        if (!name) {
          name = (await fetchCustomerProfile(msg.conversation_user_id).catch(() => ({ name: "Customer" }))).name;
          namesRef.current.set(msg.conversation_user_id, name);
        }
        title = name;
      }
      const body = msg.audio_path ? "🎙️ Sent a voice note" : (msg.body || "New message").slice(0, 140);

      playRingtone();
      if ("vibrate" in navigator) navigator.vibrate?.([400, 150, 400, 150, 400]);

      setAlert({ id: msg.id, title, body, href });
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setAlert(null), 9000);

      if (document.visibilityState !== "visible" && typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          const n = new Notification(`New message from ${title}`, {
            body,
            icon: "/icon-192.png",
            badge: "/icon-192.png",
            tag: `chat-${msg.conversation_user_id}`,
            requireInteraction: true,
          });
          n.onclick = () => {
            window.focus();
            router.push(href);
            n.close();
          };
        } catch {
          // some mobile browsers only allow notifications from a service worker
        }
      }
    },
    [userId, isAdmin, router]
  );

  // Listen for new messages while signed in
  useEffect(() => {
    if (!userId) return;
    const unsubscribe = subscribeToMessages(isAdmin ? null : userId, (msg, event) => {
      if (event === "INSERT") handleIncoming(msg);
    });
    return unsubscribe;
  }, [userId, isAdmin, handleIncoming]);

  useEffect(() => () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
  }, []);

  if (!user) return null;

  return (
    <>
      {/* In-app banner */}
      {alert && (
        <div className="fixed top-2 inset-x-2 sm:inset-x-auto sm:right-4 sm:w-96 z-[100]" role="alert" aria-live="assertive">
          <div className="flex items-start gap-3 bg-[#075E54] text-white rounded-2xl shadow-2xl p-3.5 border border-white/10">
            <div className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center shrink-0 animate-pulse">
              <MessageCircle size={20} />
            </div>
            <button
              type="button"
              className="flex-1 min-w-0 text-left"
              onClick={() => {
                setAlert(null);
                router.push(alert.href);
              }}
            >
              <span className="block text-[11px] font-bold uppercase tracking-wider text-emerald-200">New message</span>
              <span className="block text-sm font-black truncate">{alert.title}</span>
              <span className="block text-xs text-emerald-50 line-clamp-2">{alert.body}</span>
              <span className="inline-block mt-1.5 text-[11px] font-black bg-white text-[#075E54] px-2.5 py-1 rounded-full">Open chat</span>
            </button>
            <button type="button" onClick={() => setAlert(null)} className="p-1 text-white/70 hover:text-white" aria-label="Dismiss">
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* One-time offer to enable alerts when the app is in the background */}
      {showPrompt && !alert && (
        <div className={`fixed ${onChat ? "top-16" : "bottom-20 md:bottom-4"} inset-x-3 sm:inset-x-auto sm:right-4 sm:w-80 z-[90]`}>
          <div className="flex items-center gap-2.5 bg-white border border-gray-200 rounded-2xl shadow-xl p-3">
            <BellRing size={20} className="text-emerald-700 shrink-0" />
            <p className="flex-1 text-xs text-gray-700">
              {isAdmin ? "Get alerted when customers message you." : "Get alerted when UG Made replies to you."}
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  await Notification.requestPermission();
                } catch {
                  // ignore
                }
                getAudio()?.resume().catch(() => {});
                dismissPrompt();
              }}
              className="px-3 py-1.5 bg-emerald-700 text-white text-xs font-black rounded-lg shrink-0"
            >
              Turn on
            </button>
            <button type="button" onClick={dismissPrompt} className="p-1 text-gray-400 hover:text-gray-700" aria-label="Not now">
              <X size={15} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
