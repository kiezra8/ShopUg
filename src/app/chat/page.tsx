"use client";

import React, { useState, useEffect, useRef, useCallback, Suspense } from "react";
import Link from "next/link";
import { SafeImage } from "@/components/ui/SafeImage";
import { useSiteContent } from "@/context/SiteContentContext";
import { siteImageKey } from "@/lib/data/siteService";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Phone,
  Video,
  Paperclip,
  Smile,
  Mic,
  Send,
  Check,
  CheckCheck,
  Play,
  Pause,
  Trash2,
  Shield,
  ShoppingBag,
  PhoneCall,
  Loader2,
  CornerUpLeft,
  X
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { ChatScreen } from "@/components/chat/ChatScreen";
import { createWavBackup } from "@/lib/chat/wavBackup";
import {
  ChatMessage,
  ChatRole,
  Conversation,
  fetchConversations,
  fetchCustomerProfile,
  fetchMessages,
  getVoiceNoteUrl,
  markConversationRead,
  sendMessage,
  subscribeToMessages,
  uploadVoiceNote,
} from "@/lib/chat/chatService";
import { RiderProfile, fetchRiders } from "@/lib/data/orderService";


/** Message text with tappable links: "/track?order=…" opens live tracking, web addresses open in a new tab */
function MessageText({ text }: { text: string }) {
  const parts = text.split(/(\/track\?order=[0-9a-fA-F-]+|https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((part, i) => {
        if (/^\/track\?order=/.test(part)) {
          return (
            <Link
              key={i}
              href={part}
              className="inline-flex items-center gap-1 my-1 px-3 py-1.5 rounded-full bg-[#00a884] text-white text-xs font-bold no-underline"
            >
              🏍️ Track your order live
            </Link>
          );
        }
        if (/^https?:\/\//.test(part)) {
          return (
            <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="text-[#027eb5] underline break-all">
              {part}
            </a>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </>
  );
}

const formatTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const formatTimer = (sec: number) => {
  const mins = Math.floor(sec / 60);
  const secs = sec % 60;
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`;
};

/** Stable pseudo-waveform per message id */
function waveformFor(id: string): number[] {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return Array.from({ length: 22 }, () => {
    h = (h * 1103515245 + 12345) >>> 0;
    return (h % 24) + 6;
  });
}

interface ChatThreadProps {
  conversationUserId: string;
  viewerRole: ChatRole;
  title: string;
  subtitle: string;
  onBack: () => void;
  /** Order summary sent from the cart (customers only) */
  orderText?: string | null;
}

function ChatThread({ conversationUserId, viewerRole, title, subtitle, onBack, orderText }: ChatThreadProps) {
  const router = useRouter();
  const { user } = useAuth();
  // Support desk photo is set by the admin (Admin → Carousel & Images)
  const AVATAR = useSiteContent().imageFor(siteImageKey.supportAvatar);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [sendError, setSendError] = useState<string | null>(null);
  // Message being replied to (text or voice note)
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const swipeRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [sending, setSending] = useState(false);

  const [inputText, setInputText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [showCallModal, setShowCallModal] = useState(false);
  const [callDuration, setCallDuration] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const callTimerRef = useRef<NodeJS.Timeout | null>(null);
  // The recording in progress (each recording keeps its own audio — see startRecording)
  const activeRecordingRef = useRef<{ stop: (discard: boolean) => void } | null>(null);
  // True while the microphone is starting — extra taps are ignored so a second recording
  // can't start on top of the first one
  const startingRef = useRef(false);
  const [startingMic, setStartingMic] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const orderSentRef = useRef(false);
  // Latest reply target, read when a voice note finishes recording
  const replyToRef = useRef<ChatMessage | null>(null);
  replyToRef.current = replyTo;
  const recordingSecondsRef = useRef(0);

  const otherRole: ChatRole = viewerRole === "customer" ? "admin" : "customer";

  const addMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => {
      const i = prev.findIndex((m) => m.id === msg.id);
      if (i === -1) return [...prev, msg].sort((a, b) => a.created_at.localeCompare(b.created_at));
      const next = [...prev];
      next[i] = msg;
      return next;
    });
  }, []);

  // Load + live updates
  useEffect(() => {
    let active = true;
    // Show the last saved conversation instantly, then load the latest from the server
    const cacheKey = `ugm_chat_${conversationUserId}`;
    let hasCache = false;
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (Array.isArray(cached) && cached.length) {
        setMessages(cached);
        hasCache = true;
      }
    } catch {
      // ignore
    }
    setLoadingMessages(!hasCache);
    fetchMessages(conversationUserId)
      .then((list) => active && setMessages(list))
      .catch(() => active && setSendError("Couldn't load messages. Check your connection."))
      .finally(() => active && setLoadingMessages(false));
    markConversationRead(conversationUserId, otherRole).catch(() => {});

    const unsubscribe = subscribeToMessages(conversationUserId, (msg) => {
      addMessage(msg);
      if (msg.sender_role === otherRole && !msg.read_at) markConversationRead(conversationUserId, otherRole).catch(() => {});
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [conversationUserId, otherRole, addMessage]);

  // Keep the latest messages on the device so the chat opens instantly next time
  useEffect(() => {
    if (!messages.length) return;
    try {
      localStorage.setItem(`ugm_chat_${conversationUserId}`, JSON.stringify(messages.slice(-80)));
    } catch {
      // storage full — not critical
    }
  }, [messages, conversationUserId]);

  // Auto-scroll the message list (never the page) — only when a NEW message arrives.
  // Read-tick updates don't move the list, and someone reading older messages isn't yanked down.
  const prevCountRef = useRef(0);
  const nearBottomRef = useRef(true);
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const count = messages.length;
    const prev = prevCountRef.current;
    prevCountRef.current = count;
    if (count <= prev) return;
    if (prev === 0) {
      el.scrollTop = el.scrollHeight; // opening the chat: show the latest message straight away
      return;
    }
    const mine = messages[count - 1]?.sender_role === viewerRole;
    if (mine || nearBottomRef.current) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages, viewerRole]);

  useEffect(() => {
    const el = listRef.current;
    if (isRecording && el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [isRecording]);

  const send = useCallback(
    async (fields: { body?: string; audioPath?: string; audioDuration?: number; isOrder?: boolean; replyToId?: string | null }) => {
      if (!user) return false;
      setSending(true);
      setSendError(null);
      try {
        const msg = await sendMessage({ conversationUserId, senderId: user.id, senderRole: viewerRole, ...fields });
        addMessage(msg);
        setReplyTo(null);
        return true;
      } catch {
        setSendError("Message not sent. Check your connection and try again.");
        return false;
      } finally {
        setSending(false);
      }
    },
    [user, conversationUserId, viewerRole, addMessage]
  );

  // Order summary from the cart → send once to the admin
  useEffect(() => {
    if (!orderText || loadingMessages || orderSentRef.current || viewerRole !== "customer") return;
    orderSentRef.current = true;
    if (messages.some((m) => m.is_order && m.body === orderText)) return;
    send({ body: orderText, isOrder: true }).then((ok) => {
      if (ok) router.replace("/chat");
    });
  }, [orderText, loadingMessages, messages, viewerRole, send, router]);

  // Handle text submit
  const handleSendText = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = inputText.trim();
    if (!text || sending) return;
    setInputText("");
    const ok = await send({ body: text, replyToId: replyTo?.id });
    if (!ok) setInputText(text);
  };

  // Voice Note Recording (real microphone audio, stored in Supabase Storage)
  const startRecording = async () => {
    // Ignore extra taps while the microphone is starting or already recording
    if (startingRef.current || activeRecordingRef.current) return;
    setSendError(null);
    if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setSendError("This browser can't record voice notes. Open ShopUg in Chrome or Safari, or type your message.");
      return;
    }

    startingRef.current = true;
    setStartingMic(true);
    // Backup recorder must be created right here in the tap (iPhones only allow audio to start from a tap)
    const backup = createWavBackup();
    const resetStart = () => {
      startingRef.current = false;
      setStartingMic(false);
    };

    // Ask for the microphone — but never wait forever (iPhones sometimes don't answer)
    let stream: MediaStream;
    try {
      const request = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream = await Promise.race([
        request,
        new Promise<never>((_, reject) =>
          setTimeout(() => {
            request.then((late) => late.getTracks().forEach((t) => t.stop())).catch(() => {});
            reject(Object.assign(new Error("timeout"), { name: "TimeoutError" }));
          }, 15000)
        ),
      ]);
    } catch (err) {
      resetStart();
      backup?.cancel();
      const name = (err as { name?: string })?.name || "Error";
      const reason =
        name === "NotAllowedError" || name === "SecurityError"
          ? "Microphone access is blocked. Allow the microphone for this site (iPhone: Settings > Safari > Microphone > Allow; Android: tap the lock icon in the address bar), then try again."
          : name === "NotFoundError"
          ? "No microphone was found on this device."
          : name === "NotReadableError"
          ? "Your microphone is being used by another app or call. Close it and try again."
          : name === "TimeoutError"
          ? "The microphone didn't start. Close other apps using the microphone, reload this page, and try again."
          : "Couldn't start the microphone. Please try again.";
      setSendError(reason + " (code: " + name + ")");
      return;
    }
    backup?.attach(stream);

    // Main recorder (small files). Choose a format this phone supports.
    const chunks: Blob[] = [];
    let recorder: MediaRecorder | null = null;
    let mimeType: string | undefined;
    if (typeof MediaRecorder !== "undefined") {
      mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/aac"].find((t) => {
        try {
          return MediaRecorder.isTypeSupported(t);
        } catch {
          return false;
        }
      });
      try {
        recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        // Collect the recording in 1-second pieces so nothing is lost when it stops
        recorder.start(1000);
      } catch {
        recorder = null; // the backup recorder still captures the voice note
      }
    }
    if (!recorder && !backup) {
      stream.getTracks().forEach((t) => t.stop());
      resetStart();
      setSendError("This browser can't record voice notes. Open ShopUg in Chrome or Safari, or type your message. (code: NoRecorder)");
      return;
    }

    let finished = false;
    const finalize = async (discard: boolean) => {
      if (finished) return;
      finished = true;
      activeRecordingRef.current = null;
      const seconds = recordingSecondsRef.current;

      // Stop the main recorder and wait for its last piece of audio
      const rec = recorder;
      if (rec && rec.state !== "inactive") {
        await new Promise<void>((resolve) => {
          rec.addEventListener("stop", () => resolve(), { once: true });
          try {
            rec.stop();
          } catch {
            resolve();
          }
          setTimeout(resolve, 3000);
        });
      }
      stream.getTracks().forEach((t) => t.stop());
      if (discard) {
        backup?.cancel();
        return;
      }

      // Use the main recording if it has real audio, otherwise the backup recording
      let blob: Blob | null = null;
      if (chunks.length) {
        const main = new Blob(chunks, { type: (rec?.mimeType || mimeType || "audio/webm").split(";")[0] });
        if (main.size >= 1500) blob = main;
      }
      if (blob) backup?.cancel();
      else blob = backup?.finish() ?? null;
      if (!blob) {
        setSendError("The voice note didn't pick up any sound. Check the microphone isn't covered and try again. (code: EmptyRecording)");
        return;
      }

      setSending(true);
      try {
        let path: string;
        try {
          path = await uploadVoiceNote(conversationUserId, blob);
        } catch (err) {
          const msg = (err as { message?: string })?.message || "";
          const why = /row-level security|unauthorized|not authorized/i.test(msg)
            ? "Your session expired — please sign in again to send voice notes."
            : /bucket/i.test(msg)
            ? "Voice notes aren't set up on the server yet."
            : "Couldn't upload the voice note. Check your internet connection and try again.";
          throw new Error(why + " (code: Upload)");
        }
        const ok = await send({ audioPath: path, audioDuration: Math.max(seconds, 1), replyToId: replyToRef.current?.id });
        if (!ok) throw new Error("Voice note not sent. Check your connection and try again. (code: Send)");
      } catch (err) {
        setSendError(err instanceof Error ? err.message : "Voice note not sent. Please try again.");
      } finally {
        setSending(false);
      }
    };
    activeRecordingRef.current = { stop: (discard) => void finalize(discard) };

    resetStart();
    setIsRecording(true);
    setRecordingSeconds(0);
    recordingSecondsRef.current = 0;
    recordingTimerRef.current = setInterval(() => {
      recordingSecondsRef.current += 1;
      setRecordingSeconds(recordingSecondsRef.current);
    }, 1000);
  };

  const stopRecorder = (discard: boolean) => {
    setIsRecording(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    activeRecordingRef.current?.stop(discard);
    setRecordingSeconds(0);
  };

  const cancelRecording = () => stopRecorder(true);
  const sendVoiceNote = () => {
    if (!isRecording) return;
    stopRecorder(false);
  };

  // Play a stored voice note
  const togglePlayVoice = async (msg: ChatMessage) => {
    if (playingVoiceId === msg.id) {
      audioRef.current?.pause();
      setPlayingVoiceId(null);
      return;
    }
    audioRef.current?.pause();
    if (!msg.audio_path) return;
    const url = await getVoiceNoteUrl(msg.audio_path);
    if (!url) return setSendError("Couldn't load this voice note.");
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setPlayingVoiceId(null);
    audio.onerror = () => {
      setPlayingVoiceId(null);
      setSendError("This voice note can't be played — it didn't record properly.");
    };
    setPlayingVoiceId(msg.id);
    audio.play().catch(() => {
      setPlayingVoiceId(null);
      setSendError("This voice note can't be played on this phone.");
    });
  };

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (callTimerRef.current) clearInterval(callTimerRef.current);
      // Leaving the chat while recording: throw the recording away and switch the microphone off
      activeRecordingRef.current?.stop(true);
    },
    []
  );

  // WhatsApp Simulated Call
  const handleStartCall = () => {
    setShowCallModal(true);
    setCallDuration(0);
    callTimerRef.current = setInterval(() => {
      setCallDuration((prev) => prev + 1);
    }, 1000);
  };

  const handleEndCall = () => {
    setShowCallModal(false);
    if (callTimerRef.current) clearInterval(callTimerRef.current);
    setCallDuration(0);
  };

  const startReply = (msg: ChatMessage) => {
    setReplyTo(msg);
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  /** Who wrote a message, as shown in reply previews */
  const authorOf = (msg: ChatMessage) =>
    msg.sender_role === viewerRole ? "You" : msg.sender_role === "admin" ? "ShopUg Support" : title;

  /** Short preview of a message (for quotes) */
  const previewOf = (msg: ChatMessage) =>
    msg.audio_path ? `🎙️ Voice note (${formatTimer(msg.audio_duration || 0)})` : (msg.body || "").slice(0, 120);

  /** Jump to the original message when a quote is tapped */
  const jumpTo = (id: string) => {
    const target = document.getElementById(`msg-${id}`);
    const list = listRef.current;
    if (target && list) {
      const top = target.offsetTop - list.offsetTop - list.clientHeight / 2 + target.clientHeight / 2;
      list.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
    setHighlightId(id);
    setTimeout(() => setHighlightId((h) => (h === id ? null : h)), 1600);
  };

  return (
    <ChatScreen className="bg-[#0b141a] sm:bg-gray-100">
      {/* Container */}
      <div className="flex-1 min-h-0 w-full max-w-2xl mx-auto flex flex-col bg-[#efeae2] shadow-2xl relative overflow-hidden">

        {/* ── WhatsApp Green Top Header (#075E54) ── */}
        {/* Always visible: the name of the person you're chatting with */}
        <header className="shrink-0 z-30 bg-[#075E54] text-white px-3 py-2.5 flex items-center justify-between shadow-md">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onBack}
              className="p-1 hover:bg-black/15 rounded-full transition text-white"
              aria-label="Go back"
            >
              <ArrowLeft size={20} />
            </button>

            {/* Profile Avatar */}
            <div className="relative w-10 h-10 rounded-full overflow-hidden bg-white/20 border border-white/30 flex-shrink-0 flex items-center justify-center font-black">
              {viewerRole === "customer" ? (
                <SafeImage src={AVATAR} alt="ShopUg Orders Desk" fill className="object-cover" />
              ) : (
                <span>{title[0]?.toUpperCase()}</span>
              )}
            </div>

            {/* Contact Title & Status */}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-bold text-sm sm:text-base leading-tight truncate">{title}</h1>
                {viewerRole === "customer" && <span className="w-2 h-2 rounded-full bg-emerald-400"></span>}
              </div>
              <p className="text-[11px] text-emerald-100 truncate">{subtitle}</p>
            </div>
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 sm:gap-3 text-white">
            <button
              onClick={handleStartCall}
              className="p-1.5 hover:bg-black/15 rounded-full transition"
              title="Voice Call"
            >
              <Phone size={19} />
            </button>
            <button
              onClick={handleStartCall}
              className="p-1.5 hover:bg-black/15 rounded-full transition hidden xs:block"
              title="Video Call"
            >
              <Video size={20} />
            </button>
            <button
              onClick={() => router.push("/cart")}
              className="p-1.5 hover:bg-black/15 rounded-full transition"
              title="Cart"
            >
              <ShoppingBag size={19} />
            </button>
          </div>
        </header>

        {/* ── Chat Messages Stream Area with WhatsApp Wallpaper Pattern ── */}
        <div
          ref={listRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          }}
          className="flex-1 min-h-0 p-3 sm:p-4 overflow-y-auto overscroll-contain space-y-3"
          style={{
            backgroundColor: "#efeae2",
            backgroundImage: `radial-gradient(#d1d7db 0.75px, transparent 0.75px)`,
            backgroundSize: "20px 20px",
          }}
        >
          {/* Security Pill */}
          <div className="flex justify-center my-2">
            <div className="bg-[#ffeecd] text-[#54656f] text-[11px] px-3 py-1.5 rounded-lg shadow-2xs max-w-xs text-center flex items-center gap-1.5 leading-snug border border-[#f5d99b]">
              <Shield size={14} className="text-[#075e54] shrink-0" />
              <span>
                {viewerRole === "customer"
                  ? "Your messages go straight to the ShopUg admin team."
                  : `Replies are sent to ${title}'s ShopUg chat.`}
              </span>
            </div>
          </div>

          {/* Welcome note (customers) */}
          {viewerRole === "customer" && (
            <div className="flex w-full justify-start">
              <div className="relative max-w-[85%] sm:max-w-[75%] rounded-2xl p-2.5 sm:p-3 shadow-2xs bg-[#ffffff] text-[#111b21] rounded-tl-xs">
                <div className="flex items-center gap-1 text-[11px] font-black text-[#008069] mb-1">
                  <span>ShopUg Agent • Kampala HQ</span>
                </div>
                <div className="whitespace-pre-line font-normal break-words text-[13px] sm:text-sm">
                  👋 Jambo! Welcome to ShopUg (Made In Uganda) Live Order &amp; Support Desk. Send us a message or voice note and our team will reply here.
                </div>
              </div>
            </div>
          )}

          {loadingMessages && (
            <div className="flex justify-center py-4 text-[#54656f]">
              <Loader2 size={18} className="animate-spin" />
            </div>
          )}

          {/* Message List */}
          {messages.map((msg) => {
            const isMine = msg.sender_role === viewerRole;

            const quoted = msg.reply_to_id ? messages.find((m) => m.id === msg.reply_to_id) : undefined;

            return (
              <div
                key={msg.id}
                id={`msg-${msg.id}`}
                className={`group flex w-full items-center gap-1 ${isMine ? "justify-end" : "justify-start"}`}
                onTouchStart={(e) => (swipeRef.current = { id: msg.id, x: e.touches[0].clientX, y: e.touches[0].clientY })}
                onTouchEnd={(e) => {
                  const st = swipeRef.current;
                  swipeRef.current = null;
                  if (!st || st.id !== msg.id) return;
                  const dx = e.changedTouches[0].clientX - st.x;
                  const dy = Math.abs(e.changedTouches[0].clientY - st.y);
                  if (dx > 60 && dy < 40) startReply(msg); // swipe right → reply (like WhatsApp)
                }}
              >
                {/* Reply button (left of my messages) */}
                {isMine && (
                  <button
                    type="button"
                    onClick={() => startReply(msg)}
                    className="p-1.5 rounded-full text-[#54656f] bg-white/70 shadow-2xs opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition"
                    aria-label="Reply to this message"
                  >
                    <CornerUpLeft size={15} />
                  </button>
                )}
                <div
                  className={`relative max-w-[80%] sm:max-w-[75%] rounded-2xl p-2.5 sm:p-3 shadow-2xs text-xs sm:text-sm leading-relaxed transition ${
                    isMine
                      ? "bg-[#d9fdd3] text-[#111b21] rounded-tr-xs"
                      : "bg-[#ffffff] text-[#111b21] rounded-tl-xs"
                  } ${highlightId === msg.id ? "ring-2 ring-[#00a884] ring-offset-2" : ""}`}
                >
                  {/* Sender label for the other side */}
                  {!isMine && (
                    <div className="flex items-center gap-1 text-[11px] font-black text-[#008069] mb-1">
                      <span>{msg.sender_role === "admin" ? "ShopUg Agent • Kampala HQ" : title}</span>
                    </div>
                  )}

                  {/* Quoted message this one replies to — tap to jump to it */}
                  {msg.reply_to_id && (
                    <button
                      type="button"
                      onClick={() => quoted && jumpTo(quoted.id)}
                      className={`block w-full text-left mb-1.5 rounded-lg border-l-4 border-[#00a884] px-2 py-1 ${
                        isMine ? "bg-[#c6efc0]" : "bg-[#f0f2f5]"
                      }`}
                    >
                      <span className="block text-[11px] font-black text-[#008069]">{quoted ? authorOf(quoted) : "Message"}</span>
                      <span className="block text-[11px] text-[#54656f] line-clamp-2">{quoted ? previewOf(quoted) : "Original message not available"}</span>
                    </button>
                  )}

                  {msg.is_order && (
                    <div className="text-[10px] font-black uppercase tracking-wider text-[#008069] mb-1">🛒 Order</div>
                  )}

                  {msg.is_auto && (
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#8696a0] mb-0.5">Automatic reply</div>
                  )}

                  {/* Text content with whitespace preserve for order format */}
                  {msg.body && (
                    <div className="whitespace-pre-line font-normal break-words text-[13px] sm:text-sm">
                      <MessageText text={msg.body} />
                    </div>
                  )}

                  {/* Voice Note Bubble */}
                  {msg.audio_path && (
                    <div className="flex items-center gap-2.5 py-1 min-w-[210px] sm:min-w-[240px]">
                      {/* Play/Pause round button */}
                      <button
                        onClick={() => togglePlayVoice(msg)}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition shadow-xs shrink-0 ${
                          playingVoiceId === msg.id
                            ? "bg-[#075E54] text-white"
                            : "bg-[#00a884] text-white hover:bg-[#075E54]"
                        }`}
                        aria-label={playingVoiceId === msg.id ? "Pause voice note" : "Play voice note"}
                      >
                        {playingVoiceId === msg.id ? (
                          <Pause size={17} />
                        ) : (
                          <Play size={17} className="ml-0.5" />
                        )}
                      </button>

                      {/* Waveform graphic */}
                      <div className="flex-1 flex items-center gap-0.5 h-6">
                        {waveformFor(msg.id).map((height, i) => (
                          <div
                            key={i}
                            className={`w-1 rounded-full transition-all ${
                              playingVoiceId === msg.id
                                ? "bg-[#00a884] animate-pulse"
                                : "bg-[#8696a0]"
                            }`}
                            style={{ height: `${height}px` }}
                          />
                        ))}
                      </div>

                      {/* Mic icon & duration */}
                      <div className="flex flex-col items-end shrink-0">
                        <Mic size={14} className="text-[#00a884] mb-0.5" />
                        <span className="text-[10px] text-[#667781] font-mono">
                          {formatTimer(msg.audio_duration || 0)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Timestamp & read ticks */}
                  <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-[#667781] float-right">
                    <span>{formatTime(msg.created_at)}</span>
                    {isMine &&
                      (msg.read_at ? (
                        <CheckCheck size={14} className="text-[#53bdeb] stroke-[2.5]" />
                      ) : (
                        <Check size={14} className="text-[#8696a0] stroke-[2.5]" />
                      ))}
                  </div>
                </div>
                {/* Reply button (right of their messages) */}
                {!isMine && (
                  <button
                    type="button"
                    onClick={() => startReply(msg)}
                    className="p-1.5 rounded-full text-[#54656f] bg-white/70 shadow-2xs opacity-60 sm:opacity-0 sm:group-hover:opacity-100 transition"
                    aria-label="Reply to this message"
                  >
                    <CornerUpLeft size={15} />
                  </button>
                )}
              </div>
            );
          })}

          {sendError && (
            <div className="flex justify-center">
              <span className="bg-red-50 border border-red-200 text-red-700 text-[11px] px-3 py-1.5 rounded-lg">{sendError}</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* ── WhatsApp Bottom Input Bar ── */}
        <div className="shrink-0 z-30 bg-[#f0f2f5] p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] border-t border-gray-200">
          {/* Replying to… */}
          {replyTo && (
            <div className="flex items-center gap-2 mb-2 bg-white rounded-xl px-3 py-2 border-l-4 border-[#00a884] shadow-2xs">
              <CornerUpLeft size={15} className="text-[#00a884] shrink-0" />
              <div className="flex-1 min-w-0">
                <span className="block text-[11px] font-black text-[#008069]">Replying to {authorOf(replyTo)}</span>
                <span className="block text-xs text-[#54656f] truncate">{previewOf(replyTo)}</span>
              </div>
              <button type="button" onClick={() => setReplyTo(null)} className="p-1 text-gray-500 hover:text-gray-800" aria-label="Cancel reply">
                <X size={16} />
              </button>
            </div>
          )}

          {/* Voice recording active mode */}
          {isRecording ? (
            <div className="flex items-center justify-between bg-white rounded-full px-4 py-2.5 shadow-sm border border-red-200 animate-in fade-in">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-red-600 animate-ping"></span>
                <span className="text-xs font-bold text-red-600">Recording Audio...</span>
                <span className="font-mono text-xs text-gray-700 bg-gray-100 px-2 py-0.5 rounded">
                  {formatTimer(recordingSeconds)}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={cancelRecording}
                  className="p-1.5 text-gray-500 hover:text-red-600 transition"
                  title="Discard Voice Note"
                >
                  <Trash2 size={18} />
                </button>
                <button
                  onClick={sendVoiceNote}
                  className="p-2 bg-[#00a884] hover:bg-[#075E54] text-white rounded-full transition shadow-xs"
                  title="Send Voice Note"
                >
                  <Send size={16} />
                </button>
              </div>
            </div>
          ) : (
            /* Normal typing mode */
            <form onSubmit={handleSendText} className="flex items-center gap-1.5 sm:gap-2">
              <div className="flex-1 flex items-center bg-white rounded-full px-3 py-1.5 border border-gray-200 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setInputText((prev) => prev + " 🇺🇬 ")}
                  className="text-gray-500 hover:text-gray-700 p-1"
                  title="Add Flag"
                >
                  <Smile size={20} />
                </button>

                <input
                  ref={inputRef}
                  type="text"
                  placeholder={replyTo ? "Type your reply..." : "Type a message or order details..."}
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  className="flex-1 bg-transparent px-2 text-xs sm:text-sm text-gray-900 focus:outline-none"
                />

                {viewerRole === "customer" && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputText((prev) => prev + " [Confirmed Delivery Address: Kampala, Uganda] ");
                    }}
                    className="text-gray-500 hover:text-gray-700 p-1"
                    title="Attach address"
                  >
                    <Paperclip size={18} />
                  </button>
                )}
              </div>

              {/* Dynamic Mic or Send Button */}
              {inputText.trim().length > 0 ? (
                <button
                  type="submit"
                  disabled={sending}
                  className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#075E54] disabled:opacity-60 text-white flex items-center justify-center transition shadow-sm shrink-0 active:scale-95"
                  title="Send Message"
                >
                  {sending ? <Loader2 size={18} className="animate-spin" /> : <Send size={18} />}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startRecording}
                  disabled={sending || startingMic}
                  className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#075E54] disabled:opacity-60 text-white flex items-center justify-center transition shadow-sm shrink-0 active:scale-95 group"
                  title={startingMic ? "Starting microphone…" : "Tap to record voice note"}
                  aria-label={startingMic ? "Starting microphone" : "Record voice note"}
                >
                  {sending || startingMic ? <Loader2 size={18} className="animate-spin" /> : <Mic size={19} className="group-hover:scale-110 transition-transform" />}
                </button>
              )}
            </form>
          )}

          {/* Quick reply shortcuts (customers) */}
          {viewerRole === "customer" && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 px-1 text-[11px]">
              <button
                onClick={() => setInputText("How do I pay with MTN Mobile Money?")}
                className="bg-white border border-gray-300 text-gray-700 px-2.5 py-1 rounded-full whitespace-nowrap hover:border-[#00a884] transition"
              >
                💳 MTN MoMo
              </button>
              <button
                onClick={() => setInputText("How does Airtel Money escrow work?")}
                className="bg-white border border-gray-300 text-gray-700 px-2.5 py-1 rounded-full whitespace-nowrap hover:border-[#00a884] transition"
              >
                🔴 Airtel Money
              </button>
              <button
                onClick={() => setInputText("How long does delivery take to my district?")}
                className="bg-white border border-gray-300 text-gray-700 px-2.5 py-1 rounded-full whitespace-nowrap hover:border-[#00a884] transition"
              >
                🚚 Delivery Time
              </button>
              <button
                onClick={() => router.push("/cart")}
                className="bg-white border border-green-600 text-green-700 font-bold px-2.5 py-1 rounded-full whitespace-nowrap hover:bg-green-50 transition"
              >
                🛒 View Cart
              </button>
            </div>
          )}
        </div>

      </div>

      {/* ── WhatsApp Voice Call Modal Simulation ── */}
      {showCallModal && (
        <div className="fixed inset-0 z-50 bg-[#075E54]/95 flex flex-col items-center justify-between py-12 px-6 text-white backdrop-blur-sm animate-in fade-in">
          <div className="text-center">
            <span className="text-xs uppercase tracking-widest text-emerald-300">
              WhatsApp Audio Call • ShopUg Escrow
            </span>
            <h3 className="text-2xl font-black mt-2">{viewerRole === "customer" ? "ShopUg Customer Support" : title}</h3>
            <p className="text-emerald-100 text-sm mt-1">
              Connected • {formatTimer(callDuration)}
            </p>
          </div>

          <div className="relative w-32 h-32 rounded-full overflow-hidden border-4 border-white/40 shadow-2xl animate-pulse">
            <SafeImage
              src={AVATAR}
              alt="ShopUg Rep"
              fill
              className="object-cover"
            />
          </div>

          <div className="flex flex-col items-center gap-6">
            <p className="text-xs text-emerald-100 text-center max-w-xs">
              Call in progress. Our Kampala operations agent is assisting you with your order.
            </p>

            <button
              onClick={handleEndCall}
              className="w-16 h-16 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-lg transition active:scale-95"
              title="End Call"
            >
              <PhoneCall size={28} className="rotate-135" />
            </button>
          </div>
        </div>
      )}

    </ChatScreen>
  );
}

/** Admin inbox: customer and rider conversations, newest first */
function AdminInbox({ onOpen }: { onOpen: (c: Conversation) => void }) {
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [riders, setRiders] = useState<RiderProfile[]>([]);
  const [tab, setTab] = useState<"customers" | "riders">("customers");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetchRiders()
      .then(setRiders)
      .catch(() => {});
    fetchConversations()
      .then((list) => {
        setConversations(list);
        setError(null);
      })
      .catch(() => setError("Couldn't load conversations. Check that the database migration has been run."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
    return subscribeToMessages(null, () => load());
  }, [load]);

  const customerChats = conversations.filter((c) => c.role !== "rider");
  // Every rider is listed (even without messages yet) so the admin can start a chat
  const riderChats: (Conversation | RiderProfile)[] = [
    ...conversations.filter((c) => c.role === "rider"),
    ...riders.filter((r) => !conversations.some((c) => c.userId === r.id)),
  ];
  const unreadOf = (list: (Conversation | RiderProfile)[]) => list.reduce((n, c) => n + ("unread" in c && c.unread ? 1 : 0), 0);
  const shown = tab === "customers" ? customerChats : riderChats;

  return (
    <ChatScreen className="bg-[#0b141a] sm:bg-gray-100">
      <div className="flex-1 min-h-0 w-full max-w-2xl mx-auto flex flex-col bg-white shadow-2xl">
        <header className="shrink-0 z-30 bg-[#075E54] text-white px-3 py-3 flex items-center gap-2 shadow-md">
          <button onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} className="p-1 hover:bg-black/15 rounded-full" aria-label="Go back">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="font-bold text-base leading-tight">Messages</h1>
            <p className="text-[11px] text-emerald-100">ShopUg Inbox • Customers &amp; riders</p>
          </div>
        </header>

        {/* Customers / Riders */}
        <div className="shrink-0 grid grid-cols-2 bg-[#075E54] text-white text-xs font-black">
          {(["customers", "riders"] as const).map((t) => {
            const n = unreadOf(t === "customers" ? customerChats : riderChats);
            return (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`py-2.5 flex items-center justify-center gap-1.5 border-b-[3px] ${tab === t ? "border-white" : "border-transparent text-emerald-100"}`}
              >
                {t === "customers" ? "Customers" : "🏍️ Riders"}
                {n > 0 && <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[#25d366] text-white text-[10px] flex items-center justify-center">{n}</span>}
              </button>
            );
          })}
        </div>

        {loading ? (
          <div className="flex justify-center py-10 text-gray-400">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : error ? (
          <p className="text-xs text-red-700 bg-red-50 m-4 p-3 rounded-lg">{error}</p>
        ) : shown.length === 0 ? (
          <p className="text-xs text-gray-500 text-center py-12">
            {tab === "customers" ? "No customer messages yet." : "No riders yet — add them in Admin → Riders."}
          </p>
        ) : (
          <ul className="flex-1 min-h-0 overflow-y-auto divide-y divide-gray-100">
            {shown.map((item) => {
              if (!("lastMessage" in item)) {
                // Rider with no messages yet — start a chat
                return (
                  <li key={item.id}>
                    <button
                      onClick={() => onOpen({ userId: item.id, name: item.full_name, email: item.email, role: "rider" } as Conversation)}
                      className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-gray-50"
                    >
                      <div className="w-11 h-11 rounded-full bg-amber-100 flex items-center justify-center text-lg shrink-0">🏍️</div>
                      <div className="flex-1 min-w-0">
                        <span className="block text-sm font-bold text-gray-900 truncate">{item.full_name}</span>
                        <span className="block text-xs text-gray-400 truncate">Tap to start a chat</span>
                      </div>
                    </button>
                  </li>
                );
              }
              const c = item;
              return (
              <li key={c.userId}>
                <button onClick={() => onOpen(c)} className="w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-gray-50">
                  <div className={`w-11 h-11 rounded-full flex items-center justify-center font-black shrink-0 ${c.role === "rider" ? "bg-amber-100 text-lg" : "bg-emerald-100 text-emerald-800"}`}>
                    {c.role === "rider" ? "🏍️" : c.name[0]?.toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-gray-900 truncate">{c.name}</span>
                      <span className={`text-[10px] shrink-0 ${c.unread ? "text-[#00a884] font-bold" : "text-gray-400"}`}>
                        {formatTime(c.lastMessage.created_at)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-gray-500 truncate">
                        {c.lastMessage.sender_role === "admin" ? "You: " : ""}
                        {c.lastMessage.body || "🎙️ Voice note"}
                      </span>
                      {c.unread > 0 && (
                        <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#25d366] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                          {c.unread}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              </li>
              );
            })}
          </ul>
        )}
      </div>
    </ChatScreen>
  );
}

function ChatContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderParam = searchParams.get("order");
  const { user, loading, isAdmin } = useAuth();
  // Admin: the open customer chat lives in the URL (?c=<customer id>), so the back button
  // — in the chat header or the phone's own back — returns to the list of chats.
  const openId = searchParams.get("c");
  const [openInfo, setOpenInfo] = useState<{ name: string; email: string; role?: string } | null>(null);
  const knownRef = useRef<Map<string, { name: string; email: string; role?: string }>>(new Map());

  useEffect(() => {
    if (!isAdmin || !openId) {
      setOpenInfo(null);
      return;
    }
    const known = knownRef.current.get(openId);
    if (known) {
      setOpenInfo(known);
      return;
    }
    let active = true;
    fetchCustomerProfile(openId)
      .then((info) => active && setOpenInfo(info))
      .catch(() => active && setOpenInfo({ name: "Customer", email: "" }));
    return () => {
      active = false;
    };
  }, [isAdmin, openId]);

  // Chat requires an account — send guests to sign in / sign up, then back here
  useEffect(() => {
    if (loading || user) return;
    const back = orderParam ? `/chat?order=${encodeURIComponent(orderParam)}` : "/chat";
    router.replace(`/signin?reason=chat&next=${encodeURIComponent(back)}`);
  }, [loading, user, orderParam, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#efeae2] flex items-center justify-center text-xs text-gray-500">
        {loading ? "Connecting to ShopUg Chat..." : "Redirecting to sign in..."}
      </div>
    );
  }

  if (isAdmin) {
    if (!openId) {
      return (
        <AdminInbox
          onOpen={(c: Conversation) => {
            knownRef.current.set(c.userId, { name: c.name, email: c.email, role: c.role });
            router.push(`/chat?c=${encodeURIComponent(c.userId)}`);
          }}
        />
      );
    }
    return (
      <ChatThread
        key={openId}
        conversationUserId={openId}
        viewerRole="admin"
        title={openInfo?.name || "Customer"}
        subtitle={openInfo?.role === "rider" ? `🏍️ Boda rider${openInfo.email ? ` · ${openInfo.email}` : ""}` : openInfo?.email || "ShopUg customer"}
        // Opened from the list → go back to it; opened directly (e.g. from a notification) → show the list
        onBack={() => (knownRef.current.has(openId) ? router.back() : router.replace("/chat"))}
      />
    );
  }

  let orderText: string | null = null;
  if (orderParam) {
    try {
      orderText = decodeURIComponent(orderParam);
    } catch {
      orderText = orderParam;
    }
  }

  const isRider = user.role === "rider";
  return (
    <ChatThread
      conversationUserId={user.id}
      viewerRole="customer"
      title={isRider ? "ShopUg Admin" : "ShopUg Support & Orders"}
      subtitle={isRider ? "Dispatch • Rider support" : "online • Official Ugandan Desk 🇺🇬"}
      onBack={() => (window.history.length > 1 ? router.back() : router.push("/"))}
      orderText={orderText}
    />
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#efeae2] flex items-center justify-center text-xs text-gray-500">Connecting to ShopUg Chat...</div>}>
      <ChatContent />
    </Suspense>
  );
}
