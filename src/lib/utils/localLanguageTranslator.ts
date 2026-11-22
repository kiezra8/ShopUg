// UG Made AI Local Language Translation Service
// Translates Luganda, Swahili, Runyankore, Acholi, and East African queries to English
// Powered by free neural translation endpoints and Ugandan e-commerce intent parsing

import { 
  translateWithFreeAI, 
  healVoiceTranscription, 
  cleanIntentPhrases,
  dynamicSemanticParser,
  isNonEnglishLocalLanguage 
} from "./aiSearchAssistant";

export interface TranslationResult {
  original: string;
  translated: string;
  detectedLanguage: string | null;
  isTranslated: boolean;
  matchedKeywords: string[];
}

/**
 * AI-powered asynchronous query translator.
 * Uses free online AI models (Google Translate neural engine + MyMemory + Ugandan domain intelligence)
 * to translate any local language query into concise English e-commerce search keywords.
 */
export async function translateLocalQueryAI(input: string): Promise<TranslationResult> {
  if (!input || !input.trim()) {
    return {
      original: "",
      translated: "",
      detectedLanguage: null,
      isTranslated: false,
      matchedKeywords: [],
    };
  }

  const res = await translateWithFreeAI(input);
  return {
    original: res.original,
    translated: res.translated,
    detectedLanguage: res.detectedLanguage,
    isTranslated: res.isLocalLanguage && res.translated.toLowerCase() !== input.toLowerCase().trim(),
    matchedKeywords: res.matchedCategories,
  };
}

/**
 * Synchronous fast semantic translator for instant typing previews.
 * Automatically heals phonetic speech-to-text artifacts and cleans intent phrases.
 */
export function translateLocalQuery(input: string): TranslationResult {
  if (!input || !input.trim()) {
    return {
      original: "",
      translated: "",
      detectedLanguage: null,
      isTranslated: false,
      matchedKeywords: [],
    };
  }

  const healed = healVoiceTranscription(input.trim());
  const semantic = dynamicSemanticParser(healed);
  const cleaned = cleanIntentPhrases(semantic.translated || healed);
  const isLocal = Boolean(semantic.detectedLanguage) && isNonEnglishLocalLanguage(semantic.detectedLanguage);

  return {
    original: input.trim(),
    translated: cleaned || input.trim(),
    detectedLanguage: semantic.detectedLanguage || "AI Auto-Detect",
    isTranslated: isLocal && cleaned.toLowerCase() !== input.toLowerCase().trim(),
    matchedKeywords: semantic.matchedCategories,
  };
}
