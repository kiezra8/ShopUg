"use client";

// UG Made — App-wide language switching
// English is the source language of every page. When the user picks a Ugandan
// language, a DOM translator rewrites visible text (and placeholders / tooltips)
// in place and keeps doing so as React renders new content. Only text-node values
// and attributes are changed — never the DOM structure — so React stays in control.

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { APP_LANGUAGES, AppLanguage, DEFAULT_LANGUAGE, getLanguage } from "@/lib/i18n/languages";
import { getCachedTranslation, translateBatch } from "@/lib/i18n/translator";

const LANGUAGE_STORAGE_KEY = "miu_app_language";
const TRANSLATED_ATTRS = ["placeholder", "title", "aria-label"] as const;
const SKIP_SELECTOR = "script,style,noscript,code,pre,textarea,svg,[translate='no'],.notranslate";

interface LanguageContextType {
  language: AppLanguage;
  setLanguage: (code: string) => void;
  languages: AppLanguage[];
  isTranslating: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function isTranslatable(text: string): boolean {
  const t = text.trim();
  if (t.length < 2) return false;
  if (!/[A-Za-z]{2,}/.test(t)) return false; // numbers, prices, symbols
  if (/^(UGX|USh)\s?[\d,.\s]+$/i.test(t)) return false;
  return true;
}

class DomTranslator {
  private lang: string;
  private observer: MutationObserver | null = null;
  private originals = new Map<Text, string>();
  private applied = new WeakMap<Text, string>();
  private attrOriginals = new Map<Element, Record<string, string>>();
  private attrApplied = new WeakMap<Element, Record<string, string>>();
  private queue = new Set<string>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private onBusy: (busy: boolean) => void;
  private stopped = false;

  constructor(lang: string, onBusy: (busy: boolean) => void) {
    this.lang = lang;
    this.onBusy = onBusy;
  }

  start(root: HTMLElement) {
    this.scan(root);
    this.observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "characterData" && m.target.nodeType === Node.TEXT_NODE) {
          this.handleText(m.target as Text);
        } else if (m.type === "attributes" && m.target instanceof Element && m.attributeName) {
          this.handleAttr(m.target, m.attributeName);
        } else if (m.type === "childList") {
          m.addedNodes.forEach((n) => {
            if (n.nodeType === Node.TEXT_NODE) this.handleText(n as Text);
            else if (n instanceof HTMLElement) this.scan(n);
          });
        }
      }
    });
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...TRANSLATED_ATTRS],
    });
  }

  stop() {
    this.stopped = true;
    this.observer?.disconnect();
    if (this.flushTimer) clearTimeout(this.flushTimer);
    // Restore English
    this.originals.forEach((orig, node) => {
      if (node.isConnected && this.applied.get(node) === node.nodeValue) node.nodeValue = orig;
    });
    this.attrOriginals.forEach((attrs, el) => {
      if (!el.isConnected) return;
      const applied = this.attrApplied.get(el) || {};
      Object.entries(attrs).forEach(([name, orig]) => {
        if (el.getAttribute(name) === applied[name]) el.setAttribute(name, orig);
      });
    });
    this.originals.clear();
    this.attrOriginals.clear();
    this.onBusy(false);
  }

  private shouldSkip(el: Element | null): boolean {
    return !el || Boolean(el.closest(SKIP_SELECTOR));
  }

  private scan(root: HTMLElement) {
    if (this.shouldSkip(root)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      this.handleText(node as Text);
      node = walker.nextNode();
    }
    const selector = TRANSLATED_ATTRS.map((a) => `[${a}]`).join(",");
    if (root.matches(selector)) TRANSLATED_ATTRS.forEach((a) => this.handleAttr(root, a));
    root.querySelectorAll(selector).forEach((el) => TRANSLATED_ATTRS.forEach((a) => this.handleAttr(el, a)));
  }

  private handleText(node: Text) {
    if (this.stopped) return;
    const value = node.nodeValue || "";
    if (this.applied.get(node) === value) return; // our own write
    if (this.shouldSkip(node.parentElement) || !isTranslatable(value)) return;

    this.originals.set(node, value);
    const key = value.trim();
    const cached = getCachedTranslation(key, this.lang);
    if (cached !== undefined) this.applyText(node, value, cached);
    else this.enqueue(key);
  }

  private handleAttr(el: Element, name: string) {
    if (this.stopped || this.shouldSkip(el)) return;
    const value = el.getAttribute(name);
    if (!value) return;
    const applied = this.attrApplied.get(el);
    if (applied && applied[name] === value) return;
    if (!isTranslatable(value)) return;

    const originals = this.attrOriginals.get(el) || {};
    originals[name] = value;
    this.attrOriginals.set(el, originals);
    const cached = getCachedTranslation(value.trim(), this.lang);
    if (cached !== undefined) this.applyAttr(el, name, cached);
    else this.enqueue(value.trim());
  }

  private applyText(node: Text, original: string, translated: string) {
    const lead = original.match(/^\s*/)?.[0] || "";
    const trail = original.match(/\s*$/)?.[0] || "";
    const next = lead + translated + trail;
    this.applied.set(node, next);
    if (node.nodeValue !== next) node.nodeValue = next;
  }

  private applyAttr(el: Element, name: string, translated: string) {
    const applied = this.attrApplied.get(el) || {};
    applied[name] = translated;
    this.attrApplied.set(el, applied);
    if (el.getAttribute(name) !== translated) el.setAttribute(name, translated);
  }

  private enqueue(key: string) {
    this.queue.add(key);
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => this.flush(), 120);
  }

  private async flush() {
    this.flushTimer = null;
    const keys = [...this.queue];
    this.queue.clear();
    if (!keys.length) return;
    this.onBusy(true);
    let translations: Map<string, string>;
    try {
      translations = await translateBatch(keys, this.lang);
    } catch {
      translations = new Map();
    }
    if (this.stopped) return;

    this.originals.forEach((orig, node) => {
      if (!node.isConnected) {
        this.originals.delete(node);
        return;
      }
      if (node.nodeValue !== orig) return; // changed since, will be re-handled
      const t = translations.get(orig.trim());
      if (t !== undefined) this.applyText(node, orig, t);
    });
    this.attrOriginals.forEach((attrs, el) => {
      if (!el.isConnected) {
        this.attrOriginals.delete(el);
        return;
      }
      Object.entries(attrs).forEach(([name, orig]) => {
        if (el.getAttribute(name) !== orig) return;
        const t = translations.get(orig.trim());
        if (t !== undefined) this.applyAttr(el, name, t);
      });
    });
    if (!this.queue.size) this.onBusy(false);
  }
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [languageCode, setLanguageCode] = useState<string>(DEFAULT_LANGUAGE);
  const [isTranslating, setIsTranslating] = useState(false);
  const translatorRef = useRef<DomTranslator | null>(null);

  // Restore saved choice
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (saved && APP_LANGUAGES.some((l) => l.code === saved)) setLanguageCode(saved);
    } catch {
      // storage blocked — stay on English
    }
  }, []);

  // Run DOM translator for non-English languages
  useEffect(() => {
    document.documentElement.lang = languageCode === "en" ? "en" : languageCode;
    translatorRef.current?.stop();
    translatorRef.current = null;
    if (languageCode === DEFAULT_LANGUAGE) return;

    const translator = new DomTranslator(languageCode, setIsTranslating);
    translatorRef.current = translator;
    translator.start(document.body);
    return () => translator.stop();
  }, [languageCode]);

  const setLanguage = useCallback((code: string) => {
    const lang = getLanguage(code);
    setLanguageCode(lang.code);
    try {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, lang.code);
    } catch {
      // ignore
    }
  }, []);

  return (
    <LanguageContext.Provider
      value={{ language: getLanguage(languageCode), setLanguage, languages: APP_LANGUAGES, isTranslating }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage(): LanguageContextType {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error("useLanguage must be used within a LanguageProvider");
  return ctx;
}
