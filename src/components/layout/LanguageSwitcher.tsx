"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2 } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { availableProviders } from "@/lib/i18n/translator";

interface LanguageSwitcherProps {
  /** "dark" for the black utility bar, "light" for white surfaces */
  variant?: "dark" | "light";
  /** Show the full list inline (Settings page) instead of a dropdown */
  inline?: boolean;
}

export const LanguageSwitcher: React.FC<LanguageSwitcherProps> = ({ variant = "light", inline = false }) => {
  const { language, setLanguage, languages, isTranslating } = useLanguage();
  const [open, setOpen] = useState(false);
  const [, forceRefresh] = useState(0);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    forceRefresh((n) => n + 1); // re-check provider keys each time the list opens
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const list = (
    <ul className={inline ? "grid grid-cols-1 sm:grid-cols-2 gap-2" : "max-h-80 overflow-y-auto py-1"}>
      {languages.map((lang) => {
        const active = lang.code === language.code;
        const ready = lang.code === "en" || availableProviders(lang).length > 0;
        // Languages no translator can serve right now are left out (they appear once the AI translator is on)
        if (!ready && !active) return null;
        const viaNear = !lang.google && lang.googleNear && availableProviders(lang).every((p) => p === "google");
        return (
          <li key={lang.code}>
            <button
              type="button"
              onClick={() => {
                setLanguage(lang.code);
                setOpen(false);
              }}
              className={`w-full text-left flex items-center gap-2.5 transition ${
                inline
                  ? `p-3 rounded-xl border ${
                      active ? "border-emerald-700 bg-emerald-50" : "border-gray-200 hover:bg-gray-50"
                    }`
                  : `px-3 py-2 ${active ? "bg-emerald-50" : "hover:bg-gray-50"}`
              }`}
            >
              <span
                className={`shrink-0 w-9 text-center text-[11px] font-black rounded-md py-1 ${
                  active ? "bg-emerald-700 text-white" : "bg-gray-100 text-gray-700"
                }`}
              >
                {lang.short}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-gray-900 truncate">
                  {lang.nativeName}
                  {lang.nativeName !== lang.name && (
                    <span className="font-medium text-gray-500"> · {lang.name}</span>
                  )}
                </span>
                <span className="block text-[11px] text-gray-500 truncate">
                  {lang.spokenIn}
                  {viaNear && ` · uses ${lang.googleNear!.via} wording`}
                </span>
              </span>
              {active && <Check size={16} className="text-emerald-700 shrink-0" />}
            </button>
          </li>
        );
      })}
    </ul>
  );

  if (inline) {
    return (
      <div translate="no">
        {list}
        {isTranslating && (
          <p className="mt-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <Loader2 size={13} className="animate-spin" /> Translating the app…
          </p>
        )}
      </div>
    );
  }

  return (
    <div ref={ref} className="relative" translate="no">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1 rounded-lg transition ${
          variant === "dark"
            ? "px-2 py-0.5 text-[11px] text-gray-200 hover:text-white bg-gray-800"
            : "p-2 text-gray-700 hover:text-emerald-700 hover:bg-gray-100"
        }`}
        aria-label="Change app language"
        aria-expanded={open}
      >
        {isTranslating ? (
          <Loader2 size={variant === "dark" ? 12 : 16} className="animate-spin" />
        ) : (
          <span
            className={`font-black tracking-tight leading-none ${
              variant === "dark" ? "text-[11px]" : "text-[12px] px-1.5 py-1 rounded-md border border-gray-300"
            }`}
          >
            {language.short}
          </span>
        )}
        <ChevronDown size={variant === "dark" ? 11 : 13} />
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 w-64 bg-white border border-gray-200 rounded-lg shadow-xl z-[60] text-gray-900">
          <div className="px-3 py-2 border-b border-gray-100">
            <p className="text-xs font-black text-gray-900">App language</p>
            <p className="text-[11px] text-gray-500">Choose the language for the whole app</p>
          </div>
          {list}
        </div>
      )}
    </div>
  );
};
