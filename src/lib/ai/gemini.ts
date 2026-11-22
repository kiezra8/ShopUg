// UG Made — Gemini AI, called through the Supabase Edge Function "ai"
// The Gemini API key lives only on Supabase (secret GEMINI_API_KEY) — never in the website.

import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

let unavailable = false; // set when the function isn't deployed / key missing, to stop retrying

export function hasGemini(): boolean {
  return isSupabaseConfigured && !unavailable;
}

async function invokeAi<T>(task: string, payload: Record<string, unknown>): Promise<T | null> {
  if (!hasGemini()) return null;
  try {
    const { data, error } = await createClient().functions.invoke("ai", { body: { task, ...payload } });
    if (error) {
      const status = (error as { context?: { status?: number } }).context?.status;
      if (status === 404 || status === 500) unavailable = true;
      return null;
    }
    return ((data as { result?: T })?.result ?? null) as T | null;
  } catch {
    return null;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buf.length; i += 0x8000) {
    binary += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

export interface GeminiVoiceResult {
  transcript: string;
  language: string;
  english_query: string;
}

/** Transcribe a spoken product search (any Ugandan language) and turn it into English keywords */
export async function geminiTranscribeSearch(audio: Blob, languageHint: string): Promise<GeminiVoiceResult | null> {
  const mime = (audio.type || "audio/webm").split(";")[0];
  return invokeAi<GeminiVoiceResult>("transcribe", { audio: await blobToBase64(audio), mime, language: languageHint });
}

/** Ask Gemini which catalogue products match a search query. Returns product ids, best first. */
export async function geminiMatchProducts(
  query: string,
  catalogue: { id: string; name: string; category?: string; local?: string }[]
): Promise<string[]> {
  const res = await invokeAi<{ ids?: unknown }>("match", { query, catalogue });
  const ids = Array.isArray(res?.ids) ? (res!.ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
  return ids.filter((id) => catalogue.some((p) => p.id === id));
}

/** Translate a search query from a local language into English keywords */
export async function geminiTranslateQuery(text: string): Promise<{ translated?: string; detectedLanguage?: string } | null> {
  return invokeAi("translate_query", { text });
}

/** Translate UI strings into a Ugandan language (same order/length, or null) */
export async function geminiTranslateUi(texts: string[], language: string): Promise<(string | null)[] | null> {
  const res = await invokeAi<unknown[]>("translate_ui", { texts, language });
  if (!Array.isArray(res) || res.length !== texts.length) return null;
  return res.map((t) => (typeof t === "string" ? t : null));
}
