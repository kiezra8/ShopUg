"use client";

// ShopUg Voice Search — speak a product in any Ugandan language.
//
// How the user is heard:
//  • English → the browser's own speech engine (instant, very accurate for English).
//  • Any other language → the recording goes to an AI that really understands Ugandan languages:
//      – Sunbird AI (Ugandan speech model) when a Sunbird key is saved in Settings, otherwise
//      – Google Gemini (through the "ai" Edge Function), which recognises every listed language.
//    Audio is recorded as 16 kHz WAV, which both AIs accept and which works on iPhones too.
//  • If no AI is reachable, the browser listens with the closest-sounding language
//    (Swahili for Bantu languages).
// Either way the words are matched phonetically against each product's local names, so
// "engatto" still finds shoes even when the browser writes "in gatto".

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Mic, Square, X, Sparkles, AlertCircle, ArrowRight, RotateCcw, Loader2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { APP_LANGUAGES, getLanguage } from "@/lib/i18n/languages";
import { getSavedSunbirdKey, sunbirdSpeechToText, translateToEnglish } from "@/lib/i18n/translator";
import { checkAiAvailable, geminiTranscribeSearch } from "@/lib/ai/gemini";
import { createWavBackup, WavBackup } from "@/lib/chat/wavBackup";
import { translateWithFreeAI, cleanIntentPhrases, healVoiceTranscription } from "@/lib/utils/aiSearchAssistant";
import { searchProducts, LocalMatch } from "@/lib/utils/localSearch";
import { useProducts } from "@/context/ProductsContext";
import { productHref } from "@/lib/utils/links";

interface VoiceSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSearch: (finalQuery: string, originalQuery: string) => void;
}

type Phase = "idle" | "listening" | "processing" | "done";

const EXAMPLES: Record<string, string[]> = {
  lg: ["Engatto", "Emmwanyi", "Omubisi gw'enjuki", "Ekibbo"],
  sw: ["Viatu", "Kahawa", "Asali", "Kikapu"],
  nyn: ["Omwani", "Obwoki", "Ekitabo"],
  ach: ["Mo kic", "Moo yaa"],
  en: ["Leather shoes", "Coffee", "Honey", "Woven basket"],
};

function getSpeechRecognition(): any {
  if (typeof window === "undefined") return null;
  return (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;
}

export const VoiceSearchModal: React.FC<VoiceSearchModalProps> = ({ isOpen, onClose, onSearch }) => {
  const { language: appLanguage } = useLanguage();
  const { products } = useProducts();
  const [langCode, setLangCode] = useState(appLanguage.code);
  const lang = getLanguage(langCode);

  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [englishQuery, setEnglishQuery] = useState("");
  const [matches, setMatches] = useState<LocalMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [level, setLevel] = useState(0);

  const recognitionRef = useRef<any>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoSubmitRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechRef = useRef("");
  const alternativesRef = useRef("");
  const finishRef = useRef<(() => void) | null>(null);
  const wavRef = useRef<WavBackup | null>(null);
  const stopRecordingRef = useRef<(() => void) | null>(null);
  const sessionRef = useRef(0); // bumps on every start/stop so stale callbacks are ignored

  // Which engine is hearing the user (Sunbird / Gemini AI when they're really available, otherwise the browser)
  const [aiEngine, setAiEngine] = useState<"sunbird" | "gemini" | null>(null);

  // Follow the app language when the modal opens
  useEffect(() => {
    if (isOpen) setLangCode(appLanguage.code);
  }, [isOpen, appLanguage.code]);

  // Find out early (when the browser is idle) whether the speech AI is reachable,
  // so the microphone starts instantly when the shopper opens voice search.
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const run = () => void checkAiAvailable();
    if (w.requestIdleCallback) w.requestIdleCallback(run);
    else setTimeout(run, 2000);
  }, []);

  const clearTimers = () => {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    if (autoSubmitRef.current) clearTimeout(autoSubmitRef.current);
    silenceTimerRef.current = null;
    autoSubmitRef.current = null;
  };

  const releaseAudio = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setLevel(0);
  }, []);

  const stopEverything = useCallback(() => {
    sessionRef.current++;
    clearTimers();
    stopRecordingRef.current = null;
    wavRef.current?.cancel();
    wavRef.current = null;
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    finishRef.current = null;
    if (recorderRef.current && recorderRef.current.state !== "inactive") {
      recorderRef.current.onstop = null;
      recorderRef.current.stop();
    }
    recorderRef.current = null;
    releaseAudio();
  }, [releaseAudio]);

  /** Turn what we heard into product matches + an English query */
  const processSpeech = useCallback(
    async (raw: string, alternatives = "", presetEnglish = "") => {
      const heard = raw.trim();
      if (!heard) {
        setPhase("idle");
        setError("We didn't catch any words. Tap the microphone and say the product name.");
        return;
      }
      setPhase("processing");
      setTranscript(heard);

      const healed = healVoiceTranscription(heard);
      let english = cleanIntentPhrases(presetEnglish);
      if (english) {
        // already translated by the AI that transcribed the audio
      } else if (lang.code === "en") {
        english = cleanIntentPhrases(healed);
      } else {
        const viaProvider = await translateToEnglish(healed, lang.code).catch(() => null);
        english = viaProvider ? cleanIntentPhrases(viaProvider) : "";
        if (!english) {
          const ai = await translateWithFreeAI(healed).catch(() => null);
          english = ai?.translated || "";
        }
      }

      const found = searchProducts(products, `${heard} ${healed} ${alternatives}`, english).slice(0, 3);
      setEnglishQuery(english);
      setMatches(found);
      setPhase("done");

      // With direct matches, let the shopper pick one; otherwise go straight to results
      if (!found.length) {
        autoSubmitRef.current = setTimeout(() => {
          onSearch(english || heard, heard);
          onClose();
        }, 1600);
      }
    },
    [lang.code, onSearch, onClose, products]
  );

  /** Mic level meter + silence detection (used for AI recording) */
  const monitorLevel = useCallback(
    (stream: MediaStream, onSilence: () => void) => {
      try {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx: AudioContext = new Ctx();
        audioCtxRef.current = ctx;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 512;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        let heardVoice = false;
        let quietSince = performance.now();
        const startedAt = performance.now();

        const tick = () => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += Math.abs(data[i] - 128);
          const lvl = Math.min(1, sum / data.length / 20);
          setLevel(lvl);
          const now = performance.now();
          if (lvl > 0.12) {
            heardVoice = true;
            quietSince = now;
          }
          if ((heardVoice && now - quietSince > 1600) || now - startedAt > 12000) {
            onSilence();
            return;
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // no analyser — user taps stop instead
      }
    },
    []
  );

  const startAiRecording = useCallback(
    async (engine: "sunbird" | "gemini") => {
      const session = sessionRef.current;
      const isCurrent = () => sessionRef.current === session;
      // WAV recorder must be created before any await (iPhones only allow audio from a tap)
      const wav = createWavBackup();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (!isCurrent()) {
        stream.getTracks().forEach((t) => t.stop());
        wav?.cancel();
        return;
      }
      streamRef.current = stream;
      wav?.attach(stream);
      wavRef.current = wav;

      // Normal recorder as a second copy (used if the WAV recorder captured nothing)
      const chunks: Blob[] = [];
      let recorder: MediaRecorder | null = null;
      if (typeof MediaRecorder !== "undefined") {
        try {
          recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
          recorder.start();
        } catch {
          recorder = null;
        }
      }
      recorderRef.current = recorder;
      if (!recorder && !wav) throw new Error("NoRecorder");

      let stopped = false;
      const stop = async () => {
        if (stopped || !isCurrent()) return;
        stopped = true;
        stopRecordingRef.current = null;
        if (recorder && recorder.state !== "inactive") {
          await new Promise<void>((resolve) => {
            recorder!.onstop = () => resolve();
            recorder!.stop();
            setTimeout(resolve, 800); // never wait forever
          });
        }
        recorderRef.current = null;
        const wavBlob = wav?.finish() ?? null;
        wavRef.current = null;
        releaseAudio();
        if (!isCurrent()) return;

        const recBlob = chunks.length ? new Blob(chunks, { type: recorder?.mimeType || "audio/webm" }) : null;
        const blob = wavBlob || (recBlob && recBlob.size > 2000 ? recBlob : null);
        if (!blob) {
          setPhase("idle");
          setError("We didn't hear anything. Tap the microphone and say the product name.");
          return;
        }

        setPhase("processing");
        const engineName = engine === "sunbird" ? "Sunbird AI" : "the AI";
        try {
          if (engine === "sunbird") {
            const text = await sunbirdSpeechToText(blob, lang.code);
            if (!isCurrent()) return;
            if (text) return processSpeech(text);
          } else {
            const res = await geminiTranscribeSearch(blob, lang.name);
            if (!isCurrent()) return;
            if (res?.transcript?.trim()) return processSpeech(res.transcript, "", res.english_query || "");
          }
          setPhase("idle");
          setError(`${engineName} couldn't understand that recording. Please try again a little closer to the mic.`);
        } catch {
          if (!isCurrent()) return;
          setPhase("idle");
          setError(`Couldn't reach ${engineName}. Check your internet connection and try again.`);
        }
      };
      stopRecordingRef.current = stop;
      setPhase("listening");
      monitorLevel(stream, () => void stop());
    },
    [lang.code, lang.name, monitorLevel, processSpeech, releaseAudio]
  );

  const startBrowserRecognition = useCallback(
    (locale: string, nextLocale: string | null) => {
      const SR = getSpeechRecognition();
      if (!SR) {
        setError("Voice search needs Chrome, Edge or Safari. You can also type the word in the search bar.");
        setPhase("idle");
        return;
      }
      const recognition = new SR();
      recognitionRef.current = recognition;
      recognition.lang = locale;
      // continuous = true so the engine doesn't cut off mid-sentence on short pauses.
      // We collect all results and auto-submit after 2 s of silence or when the user taps "Done speaking".
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;
      let finished = false;
      const isCurrent = () => recognitionRef.current === recognition;

      const finish = () => {
        if (finished || !isCurrent()) return;
        finished = true;
        clearTimers();
        try {
          recognition.stop();
        } catch {
          // ignore
        }
        processSpeech(speechRef.current, alternativesRef.current);
      };
      finishRef.current = finish;

      recognition.onstart = () => setPhase("listening");
      recognition.onresult = (event: any) => {
        if (!isCurrent()) return;
        // Accumulate ALL results (continuous mode fires per utterance, not once)
        const best: string[] = [];
        const alts: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          best.push(res[0]?.transcript || "");
          for (let a = 1; a < res.length; a++) if (res[a]?.transcript) alts.push(res[a].transcript);
        }
        speechRef.current = best.join(" ").trim();
        alternativesRef.current = alts.join(" ");
        setTranscript(speechRef.current);
        setLevel(0.6 + Math.random() * 0.4);

        // Reset silence timer on every new word — only finish after 2 s of genuine silence
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(finish, 2000);
      };
      recognition.onerror = (event: any) => {
        if (!isCurrent() || finished) return;
        if (event.error === "language-not-supported" && nextLocale) {
          finished = true;
          startBrowserRecognition(nextLocale, null);
          return;
        }
        if (event.error === "no-speech" && speechRef.current) return finish();
        if (event.error === "aborted") return;
        // "no-speech" with continuous=true fires after a long silent start — give the user another chance
        if (event.error === "no-speech") {
          setLevel(0);
          return; // keep listening; user may still speak
        }
        finished = true;
        setPhase("idle");
        setError(
          event.error === "not-allowed" || event.error === "service-not-allowed"
            ? "Microphone access was blocked. Allow the microphone in your browser's address bar and try again."
            : event.error === "network"
            ? "Voice search needs an internet connection. Check your data or Wi-Fi."
            : "Voice search hit a problem. Tap the microphone to try again."
        );
      };
      recognition.onend = () => {
        if (!isCurrent() || finished) return;
        // continuous=true: onend fires when the engine auto-restarts or we stopped it
        if (speechRef.current) {
          finish();
        } else {
          // Engine restarted itself (common on Chrome mobile) — restart to keep listening
          if (!finished) {
            try {
              recognition.start();
            } catch {
              finished = true;
              setPhase("idle");
              setError("We didn't hear anything. Tap the microphone and say the product name clearly.");
            }
          }
        }
      };
      try {
        recognition.start();
      } catch {
        setPhase("idle");
        setError("Couldn't start the microphone. Tap to try again.");
      }
    },
    [processSpeech]
  );

  const startListening = useCallback(async () => {
    stopEverything();
    setError(null);
    setNotice(null);
    setTranscript("");
    setEnglishQuery("");
    setMatches([]);
    speechRef.current = "";
    alternativesRef.current = "";

    const session = sessionRef.current;

    // Non-English speech goes to an AI that understands Ugandan languages:
    // Sunbird (if the user saved a key) or Gemini (when the "ai" Edge Function is deployed).
    // (English too when the browser has no speech engine of its own, e.g. inside the Android app.)
    let engine: "sunbird" | "gemini" | null = null;
    if (lang.code !== "en" || !getSpeechRecognition()) {
      if (lang.sunbird && getSavedSunbirdKey()) engine = "sunbird";
      else if (await checkAiAvailable()) engine = "gemini";
    }
    if (sessionRef.current !== session) return; // closed or restarted meanwhile
    setAiEngine(engine);
    if (engine && typeof navigator.mediaDevices?.getUserMedia === "function") {
      try {
        await startAiRecording(engine);
        return;
      } catch (err) {
        releaseAudio();
        setAiEngine(null);
        const name = (err as { name?: string })?.name;
        if (name === "NotAllowedError" || name === "SecurityError") {
          setPhase("idle");
          setError("Microphone access was blocked. Allow the microphone in your browser settings and try again.");
          return;
        }
      }
    }

    // Browser speech engine fallback.
    // Chrome / Edge natively understand: English (en-US/en-UG), Swahili (sw-KE), and some others.
    // For Ugandan languages the browser has never heard of, we try their speechFallback locale
    // (usually sw-KE for Bantu languages, en-US for Nilotic ones) and then match the transcript
    // phonetically against local product names stored in the catalogue.
    const knownLocales: Record<string, string> = {
      en: "en-UG",
      sw: "sw-KE",
      rw: "rw-RW",
    };
    const primary = knownLocales[lang.code] || lang.speechFallback || "en-UG";
    const backup = primary === "en-UG" || primary === "en-US" ? null : "en-UG";
    if (!knownLocales[lang.code]) {
      setNotice(
        `The speech AI is offline, so we're listening with the closest-sounding language and matching ${lang.name} product names phonetically.`
      );
    }
    startBrowserRecognition(primary, backup);
  }, [lang.code, lang.name, lang.sunbird, lang.speechFallback, startBrowserRecognition, startAiRecording, stopEverything, releaseAudio]);

  const finishNow = () => {
    if (stopRecordingRef.current) {
      stopRecordingRef.current();
      return;
    }
    finishRef.current?.();
  };

  // Open → start listening; close / language change → clean up
  useEffect(() => {
    if (!isOpen) {
      stopEverything();
      setPhase("idle");
      setTranscript("");
      setMatches([]);
      setError(null);
      setNotice(null);
      return;
    }
    const t = setTimeout(startListening, 60);
    return () => {
      clearTimeout(t);
      stopEverything();
    };
    // Only restart when the screen opens or the language changes
  }, [isOpen, langCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const examples = useMemo(() => EXAMPLES[lang.code] || EXAMPLES.lg, [lang.code]);

  if (!isOpen) return null;

  const listening = phase === "listening";
  const processing = phase === "processing";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/60">
      <div className="relative w-full sm:max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100">
          <div>
            <h3 className="text-base font-black text-gray-900">Voice search</h3>
            <p className="text-[11px] text-gray-500">Say the product name in your language</p>
          </div>
          <button onClick={onClose} className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {/* Language chips */}
        <div className="flex gap-1.5 px-4 py-2.5 bg-gray-50 border-b border-gray-100 overflow-x-auto no-scrollbar" translate="no">
          {APP_LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => setLangCode(l.code)}
              className={`text-xs px-3 py-1 rounded-full font-bold whitespace-nowrap transition ${
                l.code === langCode ? "bg-emerald-700 text-white" : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
              }`}
            >
              <span className="opacity-70 mr-1">{l.short}</span>
              {l.nativeName}
            </button>
          ))}
        </div>

        <div className="p-5 flex flex-col items-center text-center overflow-y-auto">
          {/* Mic button with live level ring */}
          <div className="relative my-3">
            {listening && (
              <span
                className="absolute inset-0 rounded-full bg-red-500/25 transition-transform duration-100"
                style={{ transform: `scale(${1.15 + level * 0.6})` }}
              />
            )}
            <button
              onClick={listening ? finishNow : processing ? undefined : startListening}
              disabled={processing}
              className={`relative z-10 w-20 h-20 rounded-full flex items-center justify-center text-white shadow-xl transition ${
                listening ? "bg-red-600 hover:bg-red-700" : processing ? "bg-amber-500" : "bg-emerald-700 hover:bg-emerald-800"
              }`}
              aria-label={listening ? "Stop listening" : "Start listening"}
            >
              {listening ? <Square size={26} className="fill-current" /> : processing ? <Loader2 size={30} className="animate-spin" /> : <Mic size={32} />}
            </button>
          </div>

          <p className="text-sm font-bold text-gray-900 mb-1">
            {listening
              ? `Listening in ${lang.name}… tap to finish`
              : processing
              ? "Finding products…"
              : phase === "done"
              ? "Here's what we found"
              : "Tap the microphone and speak"}
          </p>
          <p className="text-[11px] text-gray-500 mb-3">
            {aiEngine === "sunbird"
              ? "Recognised by Sunbird AI (Ugandan speech model)"
              : aiEngine === "gemini"
              ? "Recognised by Google Gemini AI · understands Ugandan languages"
              : "Recognised by your browser · local words matched by ShopUg"}
          </p>

          {notice && <p className="w-full text-[11px] bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 mb-3 text-left">{notice}</p>}

          {transcript ? (
            <div className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3.5 text-left">
              <div className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">You said</div>
              <p className="text-sm font-bold text-gray-900 break-words">&ldquo;{transcript}&rdquo;</p>
              {englishQuery && englishQuery.toLowerCase() !== transcript.toLowerCase() && (
                <p className="mt-1.5 text-xs text-emerald-900 flex items-start gap-1.5">
                  <Sparkles size={13} className="text-emerald-700 mt-0.5 shrink-0" />
                  <span>
                    In English: <strong>{englishQuery}</strong>
                  </span>
                </p>
              )}
            </div>
          ) : (
            !error && (
              <div className="text-xs text-gray-500">
                <p className="mb-1">Try saying:</p>
                <p className="italic text-gray-700" translate="no">
                  {examples.map((e) => `“${e}”`).join(" · ")}
                </p>
              </div>
            )
          )}

          {/* Direct product matches */}
          {matches.length > 0 && (
            <div className="w-full mt-3 text-left">
              <div className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider mb-1.5">Matching products</div>
              <ul className="space-y-1.5">
                {matches.map((m) => (
                  <li key={m.product.id}>
                    <Link
                      href={productHref(m.product.slug)}
                      onClick={onClose}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-gray-200 hover:border-emerald-600 hover:bg-emerald-50 transition"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-gray-900 truncate">{m.product.name}</span>
                        {m.matchedPhrase && (
                          <span className="block text-[11px] text-emerald-800">
                            Matched “<span translate="no">{m.matchedPhrase}</span>” ({getLanguage(m.matchedLang).name})
                          </span>
                        )}
                      </span>
                      <ArrowRight size={15} className="text-gray-400 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && (
            <div className="w-full bg-red-50 border border-red-200 rounded-xl p-3 mt-3 text-xs text-red-800 flex items-start gap-2 text-left">
              <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{error}</p>
                <button onClick={startListening} className="mt-1.5 font-bold text-red-700 flex items-center gap-1 underline">
                  <RotateCcw size={12} /> Try again
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-t border-gray-100">
          <button onClick={onClose} className="text-xs font-bold text-gray-600 hover:text-gray-900">
            Cancel
          </button>
          {phase === "done" && (
            <button
              onClick={() => {
                clearTimers();
                onSearch(englishQuery || transcript, transcript);
                onClose();
              }}
              className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-black flex items-center gap-1.5"
            >
              See all results <ArrowRight size={14} />
            </button>
          )}
          {listening && (
            <button onClick={finishNow} className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black flex items-center gap-1.5">
              Done speaking <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
