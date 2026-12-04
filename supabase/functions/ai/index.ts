// ShopUg — AI Edge Function (Supabase / Deno)
// Keeps the Gemini API key on the server. The website calls this function instead of Google directly.
//
// Deploy:   npx supabase functions deploy ai --project-ref <ref>
// Secret:   npx supabase secrets set GEMINI_API_KEY=<key> --project-ref <ref>
//
// Only fixed tasks are allowed (no free-form prompts), with input size limits, so the
// function can't be used as a general-purpose free Gemini proxy.

const GEMINI_KEY = Deno.env.get("GEMINI_API_KEY") ?? "";
const MODELS = (Deno.env.get("GEMINI_MODELS") ?? "gemini-3.5-flash,gemini-flash-lite-latest,gemini-3.8-flash")
  .split(",")
  .map((m: string) => m.trim())
  .filter(Boolean);
const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") ?? "*").split(",").map((o: string) => o.trim());

const MAX_AUDIO_BASE64 = 8 * 1024 * 1024; // ~6 MB of audio
const MAX_TEXT = 4000;

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = ALLOWED_ORIGINS.includes("*") ? "*" : origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };

async function gemini(parts: Part[], json: boolean): Promise<unknown> {
  for (const model of MODELS) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(GEMINI_KEY)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
            generationConfig: { temperature: 0.1, ...(json ? { response_mime_type: "application/json" } : {}) },
          }),
          signal: AbortSignal.timeout(25000),
        }
      );
      if ([404, 429, 500, 503].includes(res.status)) continue;
      if (!res.ok) return null;
      const data = await res.json();
      const text: string = (data?.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? "").join("");
      if (!text) continue;
      if (!json) return text.trim();
      try {
        return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
      } catch {
        continue;
      }
    } catch {
      // timeout / network — next model
    }
  }
  return null;
}

const str = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.slice(0, max) : "");

async function handle(task: string, body: Record<string, unknown>): Promise<unknown> {
  switch (task) {
    // Health check used by the website to know the AI is available
    case "ping":
      return { ok: true };

    // Spoken product search → transcript + English keywords
    case "transcribe": {
      const audio = str(body.audio, MAX_AUDIO_BASE64);
      const mime = str(body.mime, 60) || "audio/webm";
      const language = str(body.language, 60) || "Luganda";
      if (!audio || !/^audio\//.test(mime)) return null;
      return gemini(
        [
          {
            text: `This is a shopper speaking a product search on a Ugandan online marketplace. They are most likely speaking ${language}, but may use any Ugandan language (Luganda, Runyankore, Rukiga, Lusoga, Acholi, Lango, Ateso, Lugbara, Alur, Rutooro, Runyoro, Lumasaba, Rufumbira/Kinyarwanda, Swahili) or English, or mix them.
Transcribe exactly what they said in the original language, identify the language, and give concise English product search keywords (drop filler like "I want", "njagala", "nataka").
Return JSON only: {"transcript": "...", "language": "...", "english_query": "..."}. If nothing intelligible was said, return empty strings.`,
          },
          { inline_data: { mime_type: mime, data: audio } },
        ],
        true
      );
    }

    // Which catalogue products match a query
    case "match": {
      const query = str(body.query, 300);
      const catalogue = Array.isArray(body.catalogue) ? body.catalogue.slice(0, 400) : [];
      if (!query || !catalogue.length) return { ids: [] };
      const lines = catalogue
        .map((p: Record<string, unknown>) => `${str(p.id, 80)} | ${str(p.name, 200)} | ${str(p.category, 100)} | ${str(p.local, 300)}`)
        .join("\n");
      return gemini(
        [
          {
            text: `You are the search engine of "ShopUg — Made In Uganda", an online marketplace. A shopper searched: "${query}" (it may be in English or any Ugandan language, may be misspelt or misheard by speech recognition).
From the catalogue below, return the ids of products that match what the shopper wants, best match first. Return an empty list if nothing fits. JSON only: {"ids": ["..."]}
Catalogue:
${lines}`,
          },
        ],
        true
      );
    }

    // Search query in a local language → English keywords
    case "translate_query": {
      const text = str(body.text, 500);
      if (!text) return null;
      return gemini(
        [
          {
            text: `You are a translator for Made In Uganda marketplace. Translate this search query from Ugandan local languages (Luganda, Swahili, Runyankore, Acholi, or Ugandan English) into concise English product search keywords. Strip intent words like "I want" or "looking for".
Input: "${text}"
Output format: JSON only
{"translated": "english keywords", "detectedLanguage": "language name"}`,
          },
        ],
        true
      );
    }

    // App interface strings → a Ugandan language
    case "translate_ui": {
      const language = str(body.language, 60);
      const texts = Array.isArray(body.texts) ? body.texts.slice(0, 60).map((t) => str(t, 500)) : [];
      if (!language || !texts.length) return null;
      return gemini(
        [
          {
            text: `Translate each English user-interface string of a Ugandan online marketplace ("ShopUg — Made In Uganda") into ${language} as spoken in Uganda. Keep brand names (ShopUg, MTN, Airtel, MoMo), numbers, prices and "UGX" unchanged. Return ONLY a JSON array of strings in the same order and of the same length.\n${JSON.stringify(texts)}`,
          },
        ],
        true
      );
    }
    default:
      return undefined;
  }
}

Deno.serve(async (req: Request) => {
  const cors = corsHeaders(req.headers.get("origin"));
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: cors });
  if (!GEMINI_KEY) {
    return Response.json({ error: "GEMINI_API_KEY secret is not set" }, { status: 500, headers: cors });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400, headers: cors });
  }

  const result = await handle(str(body.task, 40), body);
  if (result === undefined) return Response.json({ error: "Unknown task" }, { status: 400, headers: cors });
  return Response.json({ result }, { headers: cors });
});
