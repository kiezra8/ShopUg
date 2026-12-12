// ShopUg — Multi-provider translation engine for Ugandan languages
//
// Provider order for each language:
//   1. Sunbird AI  (Ugandan-built models — best for Luganda, Runyankore, Acholi, Ateso, Lugbara)  [needs key]
//   2. Google Translate free endpoint (Luganda, Swahili, Acholi, Alur, Rukiga, Kinyarwanda)      [no key]
//   3. Google Gemini (any language, lower quality for rarer ones)                                 [needs key]
// Results are cached per language in memory + localStorage so each string is only translated once.

import { AppLanguage, getLanguage, googleCodeFor } from "./languages";
import { checkAiAvailable, geminiTranslateUi, hasGemini } from "@/lib/ai/gemini";

const SUNBIRD_KEY_STORAGE = "miu_sunbird_api_key";
const CACHE_PREFIX = "miu_i18n_cache_";
const MAX_CACHE_ENTRIES = 5000;

export function getSavedSunbirdKey(): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(SUNBIRD_KEY_STORAGE) || process.env.NEXT_PUBLIC_SUNBIRD_API_KEY || "";
  } catch {
    return process.env.NEXT_PUBLIC_SUNBIRD_API_KEY || "";
  }
}

export function setSavedSunbirdKey(key: string): void {
  if (typeof window === "undefined") return;
  try {
    if (!key.trim()) localStorage.removeItem(SUNBIRD_KEY_STORAGE);
    else localStorage.setItem(SUNBIRD_KEY_STORAGE, key.trim());
  } catch {
    // storage unavailable — key only lives for this session
  }
}

/** Which providers can serve a language right now */
export function availableProviders(lang: AppLanguage): ("sunbird" | "google" | "gemini")[] {
  const list: ("sunbird" | "google" | "gemini")[] = [];
  if (lang.sunbird && getSavedSunbirdKey()) list.push("sunbird");
  if (googleCodeFor(lang)) list.push("google");
  if (hasGemini()) list.push("gemini");
  return list;
}

// ───────────────────────── Cache ─────────────────────────

const memoryCache = new Map<string, Map<string, string>>();
const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function getCache(langCode: string): Map<string, string> {
  let cache = memoryCache.get(langCode);
  if (cache) return cache;
  cache = new Map();
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + langCode);
      if (raw) {
        const obj = JSON.parse(raw) as Record<string, string>;
        Object.entries(obj).forEach(([k, v]) => cache!.set(k, v));
      }
    } catch {
      // ignore corrupted / unavailable storage
    }
  }
  memoryCache.set(langCode, cache);
  return cache;
}

function persistCache(langCode: string) {
  if (typeof window === "undefined") return;
  const existing = saveTimers.get(langCode);
  if (existing) clearTimeout(existing);
  saveTimers.set(
    langCode,
    setTimeout(() => {
      const cache = getCache(langCode);
      try {
        const entries = [...cache.entries()].slice(-MAX_CACHE_ENTRIES);
        localStorage.setItem(CACHE_PREFIX + langCode, JSON.stringify(Object.fromEntries(entries)));
      } catch {
        // quota exceeded — keep memory cache only
      }
    }, 800)
  );
}

export function getCachedTranslation(text: string, langCode: string): string | undefined {
  return getCache(langCode).get(text);
}

// ───────────────────────── Providers ─────────────────────────

async function fetchWithTimeout(url: string, init: RequestInit = {}, ms = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const unsupportedGoogle = new Set<string>();

async function googleTranslateOne(text: string, target: string, source = "en"): Promise<string | null> {
  if (unsupportedGoogle.has(target)) return null;
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(url);
  if (res.status === 400) {
    unsupportedGoogle.add(target);
    return null;
  }
  if (!res.ok) return null;
  const data = await res.json();
  if (!Array.isArray(data?.[0])) return null;
  return (data[0] as unknown[][]).map((seg) => (typeof seg?.[0] === "string" ? seg[0] : "")).join("");
}

/** Google batch: joins strings by newline in chunks (~1800 URL chars), splits back */
async function googleTranslateBatch(texts: string[], target: string): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(texts.length).fill(null);
  let chunk: number[] = [];
  let chunkLen = 0;

  const flush = async (indices: number[]) => {
    if (!indices.length) return;
    const joined = indices.map((i) => texts[i]).join("\n");
    try {
      const translated = await googleTranslateOne(joined, target);
      if (translated == null) return;
      const parts = translated.split("\n");
      if (parts.length === indices.length) {
        indices.forEach((idx, k) => (out[idx] = parts[k].trim()));
        return;
      }
    } catch {
      // fall through to one-by-one
    }
    // Line count mismatch — translate individually
    await Promise.all(
      indices.map(async (idx) => {
        try {
          out[idx] = await googleTranslateOne(texts[idx], target);
        } catch {
          out[idx] = null;
        }
      })
    );
  };

  const pending: Promise<void>[] = [];
  for (let i = 0; i < texts.length; i++) {
    const len = encodeURIComponent(texts[i]).length + 3;
    if (chunk.length && chunkLen + len > 1800) {
      pending.push(flush(chunk));
      chunk = [];
      chunkLen = 0;
    }
    chunk.push(i);
    chunkLen += len;
  }
  pending.push(flush(chunk));
  await Promise.all(pending);
  return out;
}

async function sunbirdTranslateOne(text: string, source: string, target: string): Promise<string | null> {
  const key = getSavedSunbirdKey();
  if (!key) return null;
  const res = await fetchWithTimeout("https://api.sunbird.ai/tasks/nllb_translate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ source_language: source, target_language: target, text }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const translated =
    data?.output?.translated_text ?? data?.output?.text ?? data?.translated_text ?? data?.text ?? null;
  return typeof translated === "string" ? translated : null;
}

async function sunbirdTranslateBatch(texts: string[], target: string): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(texts.length).fill(null);
  let cursor = 0;
  const worker = async () => {
    while (cursor < texts.length) {
      const idx = cursor++;
      try {
        out[idx] = await sunbirdTranslateOne(texts[idx], "eng", target);
      } catch {
        out[idx] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  return out;
}

async function geminiTranslateBatch(texts: string[], targetName: string): Promise<(string | null)[]> {
  const out: (string | null)[] = new Array(texts.length).fill(null);
  for (let start = 0; start < texts.length; start += 60) {
    const slice = texts.slice(start, start + 60);
    const res = await geminiTranslateUi(slice, targetName).catch(() => null);
    res?.forEach((t, k) => (out[start + k] = t));
  }
  return out;
}

// ───────────────────────── Public API ─────────────────────────

/**
 * Translate English UI strings into the target app language.
 * Returns a map original → translated (only for strings that were translated).
 */
export async function translateBatch(texts: string[], langCode: string): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const lang = getLanguage(langCode);
  if (lang.code === "en" || !texts.length) return result;

  const cache = getCache(lang.code);
  let missing = [...new Set(texts)].filter((t) => {
    const hit = cache.get(t);
    if (hit !== undefined) {
      result.set(t, hit);
      return false;
    }
    return true;
  });

  await checkAiAvailable(); // know whether the AI can help before choosing providers
  for (const provider of availableProviders(lang)) {
    if (!missing.length) break;
    let translated: (string | null)[] = [];
    try {
      if (provider === "sunbird") translated = await sunbirdTranslateBatch(missing, lang.sunbird!);
      else if (provider === "google") translated = await googleTranslateBatch(missing, googleCodeFor(lang)!);
      else translated = await geminiTranslateBatch(missing, lang.name);
    } catch {
      continue;
    }
    const stillMissing: string[] = [];
    missing.forEach((orig, i) => {
      const t = translated[i];
      if (t && t.trim()) {
        cache.set(orig, t);
        result.set(orig, t);
      } else {
        stillMissing.push(orig);
      }
    });
    missing = stillMissing;
  }

  persistCache(lang.code);
  return result;
}

/** Translate free text from any Ugandan language into English (used for search) */
export async function translateToEnglish(text: string, sourceLangCode?: string): Promise<string | null> {
  const lang = sourceLangCode ? getLanguage(sourceLangCode) : null;
  if (lang && lang.code !== "en" && lang.sunbird && getSavedSunbirdKey()) {
    try {
      const t = await sunbirdTranslateOne(text, lang.sunbird, "eng");
      if (t) return t;
    } catch {
      // fall through
    }
  }
  try {
    return await googleTranslateOne(text, "en", (lang && googleCodeFor(lang)) || "auto");
  } catch {
    return null;
  }
}

/**
 * Speech-to-text for Ugandan languages via Sunbird AI.
 * Returns null when no key is configured or the language is not supported.
 */
export async function sunbirdSpeechToText(audio: Blob, langCode: string): Promise<string | null> {
  const key = getSavedSunbirdKey();
  const lang = getLanguage(langCode);
  if (!key || !lang.sunbird) return null;
  const form = new FormData();
  const ext = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") ? "m4a" : "webm";
  form.append("audio", audio, `voice.${ext}`);
  form.append("language", lang.sunbird);
  form.append("adapter", lang.sunbird);
  const res = await fetchWithTimeout(
    "https://api.sunbird.ai/tasks/stt",
    { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form },
    30000
  );
  if (!res.ok) return null;
  const data = await res.json();
  const text = data?.audio_transcription ?? data?.output?.audio_transcription ?? data?.transcription ?? data?.text;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}
