"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Mic, 
  MicOff, 
  X, 
  Sparkles, 
  AlertCircle, 
  ArrowRight, 
  RotateCcw
} from "lucide-react";
import { 
  translateWithFreeAI, 
  AITranslationResult 
} from "@/lib/utils/aiSearchAssistant";

interface VoiceSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSearch: (finalQuery: string, originalQuery: string) => void;
}

// Available language choices for the speech engine
const LANGUAGE_OPTIONS = [
  { id: "auto", label: "Auto (Uganda / Luganda / Any)", code: "" },
  { id: "sw", label: "Swahili (Kiswahili)", code: "sw-KE" },
  { id: "en", label: "English", code: "en-US" },
];

export const VoiceSearchModal: React.FC<VoiceSearchModalProps> = ({
  isOpen,
  onClose,
  onSearch,
}) => {
  const [isListening, setIsListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [translationResult, setTranslationResult] = useState<AITranslationResult | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<"auto" | "sw" | "en">("auto");
  const [isSupported, setIsSupported] = useState(true);

  const recognitionRef = useRef<any>(null);
  const speechAccumulatedRef = useRef<string>("");
  const silenceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const autoSubmitTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Stop listening cleanly
  const stopListening = useCallback(() => {
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
    setIsListening(false);
  }, []);

  // Process final speech text through Free AI Translation
  const processAndSubmit = useCallback(async (textToProcess: string) => {
    if (!textToProcess.trim()) return;
    setIsTranslating(true);

    try {
      const res = await translateWithFreeAI(textToProcess.trim());
      setTranslationResult(res);
      setIsTranslating(false);

      // Auto-submit after 1.2s preview so user sees what was recognized and translated
      autoSubmitTimerRef.current = setTimeout(() => {
        const queryToSearch = res.translated || textToProcess.trim();
        onSearch(queryToSearch, textToProcess.trim());
        onClose();
      }, 1200);
    } catch {
      setIsTranslating(false);
      onSearch(textToProcess.trim(), textToProcess.trim());
      onClose();
    }
  }, [onSearch, onClose]);

  // Start Speech Recognition
  const startListening = useCallback(() => {
    if (autoSubmitTimerRef.current) {
      clearTimeout(autoSubmitTimerRef.current);
      autoSubmitTimerRef.current = null;
    }
    if (silenceTimerRef.current) {
      clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }

    setErrorMessage(null);
    setTranscript("");
    speechAccumulatedRef.current = "";
    setTranslationResult(null);
    setIsTranslating(false);

    if (typeof window === "undefined") return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setIsSupported(false);
      setErrorMessage(
        "Voice speech recognition is not supported in this browser. Please use Google Chrome, Microsoft Edge, or Safari."
      );
      return;
    }

    try {
      // Abort previous instance if any
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true; // Continuous listening so pauses between words don't prematurely abort
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      // Set language code
      const selectedOption = LANGUAGE_OPTIONS.find((l) => l.id === selectedLanguage);
      if (selectedOption && selectedOption.code) {
        recognition.lang = selectedOption.code;
      } else {
        // Auto / Uganda locale fallback
        recognition.lang = navigator.language || "en-US";
      }

      recognition.onstart = () => {
        setIsListening(true);
        setErrorMessage(null);
      };

      recognition.onresult = (event: any) => {
        let fullSpeech = "";

        for (let i = 0; i < event.results.length; ++i) {
          fullSpeech += event.results[i][0].transcript + " ";
        }

        const current = fullSpeech.trim();
        if (current) {
          speechAccumulatedRef.current = current;
          setTranscript(current);
        }

        // Reset silence timer on every speech event:
        // Automatically finishes when the speaker pauses naturally for 1.6 seconds
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
        }
        silenceTimerRef.current = setTimeout(() => {
          stopListening();
          if (speechAccumulatedRef.current) {
            processAndSubmit(speechAccumulatedRef.current);
          }
        }, 1600);
      };

      recognition.onerror = (event: any) => {
        console.warn("Speech recognition notice:", event.error);
        setIsListening(false);

        if (event.error === "no-speech") {
          // If already captured speech, ignore no-speech error
          if (speechAccumulatedRef.current) {
            processAndSubmit(speechAccumulatedRef.current);
            return;
          }
          setErrorMessage("No voice was detected. Please tap the microphone and speak clearly.");
        } else if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setErrorMessage(
            "Microphone access was denied. Please allow microphone permissions in your browser URL bar."
          );
        } else if (event.error === "audio-capture") {
          setErrorMessage("No microphone was detected. Please check that your microphone is plugged in.");
        } else if (event.error === "network") {
          setErrorMessage("Network connection issue with speech service. Please check your internet connection.");
        } else {
          setErrorMessage("Speech recognition encountered an issue. Tap the microphone to try again.");
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (err: any) {
      console.error("Speech recognition startup error:", err);
      setIsListening(false);
      setErrorMessage("Could not start microphone. Tap to try again.");
    }
  }, [selectedLanguage, processAndSubmit, stopListening]);

  // Handle open / close lifecycle
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        startListening();
      }, 250);
      return () => clearTimeout(timer);
    } else {
      stopListening();
      if (autoSubmitTimerRef.current) {
        clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
      }
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = null;
      }
      setTranscript("");
      speechAccumulatedRef.current = "";
      setTranslationResult(null);
      setErrorMessage(null);
      setIsTranslating(false);
    }
    return () => {
      stopListening();
      if (autoSubmitTimerRef.current) {
        clearTimeout(autoSubmitTimerRef.current);
      }
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
      }
    };
  }, [isOpen, selectedLanguage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-gray-100 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-100 bg-gray-50/70">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-green-100 text-green-800 rounded-lg">
              <Sparkles size={16} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-gray-900 tracking-tight flex items-center gap-1.5">
                Voice Search
                <span className="text-[10px] bg-green-700 text-white font-bold px-1.5 py-0.2 rounded-full uppercase">
                  AI Powered
                </span>
              </h3>
              <p className="text-[11px] text-gray-500">
                Speaks &amp; understands Luganda, Swahili, and English
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Language selector chips */}
        <div className="flex items-center justify-center gap-1.5 p-2.5 bg-gray-50 border-b border-gray-100 overflow-x-auto">
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              onClick={() => setSelectedLanguage(opt.id as any)}
              className={`text-xs px-3 py-1 rounded-full font-bold transition whitespace-nowrap ${
                selectedLanguage === opt.id
                  ? "bg-green-700 text-white shadow-xs"
                  : "bg-white text-gray-700 border border-gray-200 hover:bg-gray-100"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Voice Capture Content Area */}
        <div className="p-6 flex flex-col items-center justify-center text-center min-h-[230px]">
          {/* Animated Microphone Icon with Pulsing Rings */}
          <div className="relative mb-5 flex flex-col items-center">
            {/* Dynamic CSS Pulse Rings */}
            {isListening && (
              <>
                <span className="absolute -inset-3 rounded-full bg-red-500/25 animate-ping" />
                <span className="absolute -inset-6 rounded-full bg-red-500/15 animate-pulse" />
              </>
            )}

            <button
              onClick={isListening ? stopListening : startListening}
              className={`relative z-10 w-22 h-22 rounded-full flex flex-col items-center justify-center shadow-xl transition-all duration-300 ${
                isListening
                  ? "bg-red-600 hover:bg-red-700 text-white scale-105 ring-4 ring-red-200"
                  : isTranslating
                  ? "bg-amber-600 text-white animate-pulse"
                  : "bg-green-700 hover:bg-green-800 text-white hover:scale-105 ring-4 ring-green-100"
              }`}
              title={isListening ? "Tap when finished speaking" : "Tap to speak"}
            >
              {isListening ? (
                <>
                  <Mic size={34} className="animate-pulse" />
                  <span className="text-[10px] font-black uppercase tracking-tight mt-1">Tap Done</span>
                </>
              ) : isTranslating ? (
                <>
                  <Sparkles size={30} className="animate-spin" />
                  <span className="text-[10px] font-bold mt-1">Translating</span>
                </>
              ) : (
                <>
                  <MicOff size={30} />
                  <span className="text-[10px] font-bold mt-1">Tap Speak</span>
                </>
              )}
            </button>

            {/* Simulated Animated Sound Bars */}
            {isListening && (
              <div className="flex items-center gap-1 mt-3 h-4">
                <span className="w-1 bg-red-600 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-3" />
                <span className="w-1 bg-red-600 rounded-full animate-[pulse_0.4s_ease-in-out_infinite] h-4" />
                <span className="w-1 bg-red-600 rounded-full animate-[pulse_0.7s_ease-in-out_infinite] h-2" />
                <span className="w-1 bg-red-600 rounded-full animate-[pulse_0.5s_ease-in-out_infinite] h-4" />
                <span className="w-1 bg-red-600 rounded-full animate-[pulse_0.6s_ease-in-out_infinite] h-3" />
              </div>
            )}
          </div>

          {/* Status Label */}
          <div className="mb-3">
            {isListening ? (
              <p className="text-sm font-bold text-gray-900 flex items-center justify-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-ping inline-block" />
                Listening... Speak naturally now
              </p>
            ) : isTranslating ? (
              <p className="text-sm font-bold text-amber-800 flex items-center justify-center gap-1.5">
                <Sparkles size={16} className="text-amber-600 animate-spin" />
                Translating to English marketplace search...
              </p>
            ) : (
              <p className="text-sm font-medium text-gray-500">
                {transcript ? "Speech captured! Tap Search or speak again." : "Tap the microphone to search with your voice"}
              </p>
            )}
          </div>

          {/* Live Transcript Display Box */}
          {transcript ? (
            <div className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3.5 mb-2 text-left shadow-2xs">
              <div className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider mb-1">
                You Said:
              </div>
              <p className="text-sm font-bold text-gray-900 break-words leading-relaxed">
                &ldquo;{transcript}&rdquo;
              </p>

              {/* Automatic AI Translation Preview */}
              {translationResult && (
                <div className="mt-2.5 pt-2 border-t border-gray-200 flex items-start gap-2 bg-green-50/90 p-2.5 rounded-lg text-xs text-green-950">
                  <Sparkles size={15} className="text-green-700 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-extrabold text-green-900">
                      {translationResult.isLocalLanguage
                        ? `AI Translated (${translationResult.detectedLanguage}):`
                        : "Search Keywords:"}
                    </span>
                    <p className="font-black text-sm text-green-950 mt-0.5">
                      &ldquo;{translationResult.translated}&rdquo;
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="text-xs text-gray-400 space-y-1 my-1">
              <p className="font-medium text-gray-500">Try saying in your language:</p>
              <p className="italic text-gray-600">
                &ldquo;Njagala engatto z&apos;abasajja&rdquo; • &ldquo;Emmwanyi ya Mbale&rdquo; • &ldquo;Omukeeka&rdquo; • &ldquo;Viatu vya watoto&rdquo;
              </p>
            </div>
          )}

          {/* Error Message with Quick Retry */}
          {errorMessage && (
            <div className="w-full bg-red-50 border border-red-200 rounded-xl p-3 my-2 text-xs text-red-800 flex items-start gap-2 text-left">
              <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold">{errorMessage}</p>
                {isSupported ? (
                  <button
                    onClick={startListening}
                    className="mt-1.5 text-xs font-bold text-red-700 hover:text-red-900 flex items-center gap-1 underline"
                  >
                    <RotateCcw size={12} />
                    Tap here to try again
                  </button>
                ) : (
                  <button
                    onClick={onClose}
                    className="mt-1.5 text-xs font-bold text-emerald-800 hover:text-emerald-900 underline"
                  >
                    Type in the search bar instead
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between px-5 py-3 bg-gray-50 border-t border-gray-100">
          <button
            onClick={onClose}
            className="text-xs font-bold text-gray-600 hover:text-gray-900 transition"
          >
            Cancel
          </button>

          {isListening ? (
            <button
              onClick={() => {
                stopListening();
                if (speechAccumulatedRef.current) {
                  processAndSubmit(speechAccumulatedRef.current);
                }
              }}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Finish Speaking</span>
              <ArrowRight size={14} />
            </button>
          ) : transcript ? (
            <button
              onClick={() => {
                if (autoSubmitTimerRef.current) {
                  clearTimeout(autoSubmitTimerRef.current);
                }
                const target = translationResult?.translated || transcript;
                onSearch(target, transcript);
                onClose();
              }}
              className="px-4 py-2 bg-green-700 hover:bg-green-800 text-white rounded-lg text-xs font-black flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Search Products</span>
              <ArrowRight size={14} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};
