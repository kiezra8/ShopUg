// MIU AI Search & Voice Assistant
// Intelligent Multilingual Translation & Speech Processing for Made In Uganda

export interface AITranslationResult {
  original: string;
  translated: string;
  detectedLanguage: string;
  isLocalLanguage: boolean;
  source: "gemini_ai" | "free_translation_api" | "semantic_nlp";
  matchedCategories: string[];
  extractedDistrict?: string;
  priceFilter?: { maxPrice?: number; minPrice?: number };
}

export interface AIAudioResult {
  transcript: string;
  englishQuery: string;
  detectedLanguage: string;
  category?: string;
  success: boolean;
  error?: string;
}

// Local storage key for optional Google Gemini API key
const GEMINI_KEY_STORAGE = "miu_gemini_api_key";

export function getSavedGeminiKey(): string {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem(GEMINI_KEY_STORAGE) ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    ""
  );
}

export function setSavedGeminiKey(key: string): void {
  if (typeof window === "undefined") return;
  if (!key.trim()) {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  } else {
    localStorage.setItem(GEMINI_KEY_STORAGE, key.trim());
  }
}

// Common phonetic speech-to-text corrections for Ugandan languages
const PHONETIC_SPEECH_REPLACEMENTS: [RegExp, string][] = [
  [/\b(and\s+gatto|in\s+gatto|engato|angatto|nkaito|enkatto)\b/gi, "engatto shoes"],
  [/\b(am\s+wanyi|m\s+wanyi|mwanyi|omwanyi|kahawa)\b/gi, "emmwanyi coffee"],
  [/\b(a\s+matter\s+k|matoke|amatoke|ebitooke)\b/gi, "amatooke food"],
  [/\b(on\s+the\s+caker|omukeka|mikeka|emikeka)\b/gi, "omukeeka woven mats"],
  [/\b(share\s+butter|she\s+butter|bizigo|ebizigo)\b/gi, "shea butter skincare"],
  [/\b(mubisi\s+gwenjuki|mubisi|asali)\b/gi, "honey pure organic"],
  [/\b(vya\s+two|v\s+ya\s+to|viyatu)\b/gi, "viatu shoes"],
  [/\b(kitenge|vitenge|bitenge)\b/gi, "kitenge dress african fashion"],
  [/\b(kikapu|ebikapu|ebisero|ekisero)\b/gi, "handwoven baskets crafts"],
];

/**
 * Phonetically heals common browser speech-to-text mishearings
 */
export function healVoiceTranscription(transcript: string): string {
  let healed = transcript;
  for (const [regex, replacement] of PHONETIC_SPEECH_REPLACEMENTS) {
    if (regex.test(healed)) {
      healed = healed.replace(regex, replacement);
    }
  }
  return healed;
}

// Intent phrases to clean from search queries
const INTENT_PHRASES = [
  // English
  /\b(i\s+want\s+to\s+buy|i\s+want|i\s+need|looking\s+for|show\s+me|find\s+me|buy\s+me|search\s+for|please\s+bring)\b/gi,
  // Luganda
  /\b(njagala\s+kugula|njagala|nnoonya|noonya|ndaga|mpe|leeta|leta|ngula)\b/gi,
  // Swahili
  /\b(nataka\s+kununua|nataka|ninataka|natafuta|tafuta|nionyeshe|onyesha|lete|niletee)\b/gi,
];

export function cleanIntentPhrases(query: string): string {
  let cleaned = query;
  for (const regex of INTENT_PHRASES) {
    cleaned = cleaned.replace(regex, " ");
  }
  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * Helper to check if detected language is an authentic local language (non-English)
 */
export function isNonEnglishLocalLanguage(lang: string | null | undefined): boolean {
  if (!lang) return false;
  const l = lang.toLowerCase().trim();
  return !["en", "english", "eng", "auto", "unknown", ""].includes(l);
}

/**
 * Free online AI Translation service
 * Uses Google Translate GTX public endpoint + MyMemory + Semantic NLP
 */
export async function translateWithFreeAI(text: string): Promise<AITranslationResult> {
  const cleanInput = text.trim();
  if (!cleanInput) {
    return {
      original: "",
      translated: "",
      detectedLanguage: "en",
      isLocalLanguage: false,
      source: "semantic_nlp",
      matchedCategories: [],
    };
  }

  // 1. Apply phonetic healing
  const healedText = healVoiceTranscription(cleanInput);

  // 2. If user configured Gemini API key, use Gemini for high precision
  const geminiKey = getSavedGeminiKey();
  if (geminiKey) {
    try {
      const geminiPrompt = `You are a translator for Made In Uganda marketplace. Translate this search query from Ugandan local languages (Luganda, Swahili, Runyankore, Acholi, or Ugandan English) into concise English product search keywords. Strip intent words like "I want" or "looking for".
Input: "${healedText}"
Output format: JSON only
{"translated": "english keywords", "detectedLanguage": "language name"}`;

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: geminiPrompt }] }],
            generationConfig: { response_mime_type: "application/json", temperature: 0.1 },
          }),
        }
      );

      if (res.ok) {
        const gData = await res.json();
        const jsonText = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (jsonText) {
          const parsed = JSON.parse(jsonText);
          if (parsed.translated) {
            const lang = parsed.detectedLanguage || "AI Translated";
            return {
              original: cleanInput,
              translated: cleanIntentPhrases(parsed.translated) || parsed.translated,
              detectedLanguage: lang,
              isLocalLanguage: isNonEnglishLocalLanguage(lang),
              source: "gemini_ai",
              matchedCategories: [],
            };
          }
        }
      }
    } catch {
      // Fall through to free public endpoints
    }
  }

  // 3. Try Google Translate Free GTX Endpoint (supports Luganda 'lg', Swahili 'sw', Runyankore 'cgg', etc.)
  try {
    const gtxUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=en&dt=t&q=${encodeURIComponent(
      healedText
    )}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(gtxUrl, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const rawTranslated = data?.[0]?.[0]?.[0];
      const langCode = data?.[2] || "local";

      if (rawTranslated && typeof rawTranslated === "string") {
        const cleaned = cleanIntentPhrases(rawTranslated);
        const langName =
          langCode === "lg"
            ? "Luganda"
            : langCode === "sw"
            ? "Swahili"
            : langCode === "cgg"
            ? "Runyankore"
            : langCode === "ach"
            ? "Acholi"
            : langCode === "en"
            ? "English"
            : "Local Language";

        const isLocal = isNonEnglishLocalLanguage(langName);

        // Check if there are specific domain refinements needed (e.g. coffee, honey, mats)
        const semantic = dynamicSemanticParser(healedText);
        const finalEnglish = semantic.translated && semantic.detectedLanguage ? semantic.translated : cleaned || rawTranslated;

        if (finalEnglish.toLowerCase() !== cleanInput.toLowerCase()) {
          return {
            original: cleanInput,
            translated: finalEnglish,
            detectedLanguage: langName,
            isLocalLanguage: isLocal,
            source: "free_translation_api",
            matchedCategories: semantic.matchedCategories,
          };
        }
      }
    }
  } catch {
    // Timeout or network offline -> fall through to MyMemory
  }

  // 4. Try MyMemory Translation API
  try {
    const myMemoryUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      healedText
    )}&langpair=autodetect|en`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);

    const res = await fetch(myMemoryUrl, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();
      const translation = data?.responseData?.translatedText;
      if (
        translation &&
        !translation.toUpperCase().includes("PLEASE SELECT") &&
        !translation.toUpperCase().includes("INVALID") &&
        !translation.toUpperCase().includes("WARNING") &&
        translation.toLowerCase() !== healedText.toLowerCase()
      ) {
        const detLang = data?.responseData?.detectedLanguage || "Local Language";
        return {
          original: cleanInput,
          translated: cleanIntentPhrases(translation) || translation,
          detectedLanguage: detLang,
          isLocalLanguage: isNonEnglishLocalLanguage(detLang),
          source: "free_translation_api",
          matchedCategories: [],
        };
      }
    }
  } catch {
    // Fall through to semantic NLP
  }

  // 5. Intelligent fallback: Domain Semantic NLP parser
  const semantic = dynamicSemanticParser(healedText);
  const isLocal = Boolean(semantic.detectedLanguage);
  return {
    original: cleanInput,
    translated: semantic.translated || healedText,
    detectedLanguage: semantic.detectedLanguage || "English",
    isLocalLanguage: isLocal,
    source: "semantic_nlp",
    matchedCategories: semantic.matchedCategories,
  };
}

// Comprehensive Semantic Knowledge Graph for Ugandan Marketplace
const SEMANTIC_ENTITIES: {
  categories: string[];
  patterns: RegExp[];
  canonicalEnglish: string;
  language: string;
}[] = [
  // Footwear
  {
    categories: ["Footwear"],
    patterns: [/\b(engatto|ngatto|enkaito|enketo|viatu|kiatu|sapatu|sandalo|shoes?|boots?|sandals?|footwear)\b/i],
    canonicalEnglish: "leather shoes boots sandals footwear",
    language: "Luganda / Swahili",
  },
  // Coffee & Beverages
  {
    categories: ["Food & Beverages"],
    patterns: [/\b(emmwanyi|mwanyi|omwanyi|kahawa|coffee|arabica|robusta|beans?|espresso)\b/i],
    canonicalEnglish: "Arabica coffee beans ground",
    language: "Luganda / Swahili",
  },
  // Honey & Pure Organic
  {
    categories: ["Food & Beverages"],
    patterns: [/\b(mubisi|enjuki|asali|honey|bee|raw honey)\b/i],
    canonicalEnglish: "pure raw organic honey",
    language: "Luganda / Swahili",
  },
  // Kitenge & Fashion
  {
    categories: ["Fashion & Clothing"],
    patterns: [/\b(kitenge|vitenge|bitenge|engoye|ngoye|nguo|mavazi|kanzu|gomesi|dress|shirts?|dresses?|clothes?)\b/i],
    canonicalEnglish: "Kitenge African fashion dress clothing",
    language: "Luganda / Swahili",
  },
  // Bags & Leathercraft
  {
    categories: ["Bags & Accessories"],
    patterns: [/\b(ensawo|nsawo|ensaho|mkoba|mikoba|pochi|mfuko|mifuko|bags?|backpack|tote|wallet|leather)\b/i],
    canonicalEnglish: "handcrafted leather bags tote backpack",
    language: "Luganda / Swahili",
  },
  // Woven Crafts, Mats & Baskets
  {
    categories: ["Arts & Crafts"],
    patterns: [/\b(omukeeka|emikeeka|mikeeka|mkeka|mikeka|ekisero|ebisero|kikapu|vikapu|ekibbo|ebibbo|mats?|baskets?|crafts?)\b/i],
    canonicalEnglish: "handwoven baskets crafts woven mats",
    language: "Luganda / Swahili",
  },
  // Shea Butter & Skincare
  {
    categories: ["Beauty & Personal Care"],
    patterns: [/\b(ebizigo|bizigo|mafuta|olususu|shea|butter|lotion|skincare|soap|sabuuni)\b/i],
    canonicalEnglish: "Nilotica shea butter natural skincare",
    language: "Luganda / Swahili",
  },
  // Matooke, Bananas & Agricultural Food
  {
    categories: ["Food & Beverages", "Agriculture"],
    patterns: [/\b(matooke|amatooke|gonja|lumonde|muwogo|ebijanjaalo|posho|cassava|bananas?|food)\b/i],
    canonicalEnglish: "fresh matooke organic agriculture food",
    language: "Luganda / Swahili",
  },
  // Books & Stationery
  {
    categories: ["Books & Stationery"],
    patterns: [/\b(ebitabo|ekitabo|vitabu|kitabu|daftari|books?|notebooks?|stationery|school)\b/i],
    canonicalEnglish: "books novels stationery school supplies",
    language: "Luganda / Swahili",
  },
];

export function dynamicSemanticParser(input: string): {
  translated: string;
  detectedLanguage: string | null;
  matchedCategories: string[];
} {
  let cleaned = cleanIntentPhrases(input);
  const matchedCategories: string[] = [];
  const matchedTerms: string[] = [];
  let detectedLang: string | null = null;

  for (const entity of SEMANTIC_ENTITIES) {
    for (const pattern of entity.patterns) {
      if (pattern.test(cleaned)) {
        entity.categories.forEach((c) => {
          if (!matchedCategories.includes(c)) matchedCategories.push(c);
        });
        matchedTerms.push(entity.canonicalEnglish);
        detectedLang = entity.language;
        cleaned = cleaned.replace(pattern, " ");
      }
    }
  }

  const remainder = cleaned.replace(/\s+/g, " ").trim();
  const finalTerms = [...new Set([...matchedTerms, remainder])].filter(Boolean).join(" ");

  return {
    translated: finalTerms || input,
    detectedLanguage: detectedLang,
    matchedCategories,
  };
}
