// UG Made — Supported app languages
// English is the default. Every other language is a Ugandan local language
// (plus Kiswahili, Uganda's second official language).

export interface AppLanguage {
  /** Internal id, used for storage & <html lang> */
  code: string;
  /** English name */
  name: string;
  /** Name as speakers write it */
  nativeName: string;
  /** Main region / communities where it is spoken */
  spokenIn: string;
  /** Google Translate code, if Google offers this language (free, no key needed) */
  google?: string;
  /** Sunbird AI (Ugandan NLP) language code — needs a Sunbird API key */
  sunbird?: string;
  /** Browser speech-recognition locale to try first */
  speech: string;
  /** Fallback recognition locale whose sound system is closest (Bantu → Swahili) */
  speechFallback: string;
}

export const DEFAULT_LANGUAGE = "en";

export const APP_LANGUAGES: AppLanguage[] = [
  { code: "en", name: "English", nativeName: "English", spokenIn: "Nationwide", google: "en", sunbird: "eng", speech: "en-UG", speechFallback: "en-US" },
  { code: "lg", name: "Luganda", nativeName: "Oluganda", spokenIn: "Central (Buganda)", google: "lg", sunbird: "lug", speech: "lg-UG", speechFallback: "sw-KE" },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", spokenIn: "Nationwide", google: "sw", sunbird: "swa", speech: "sw-UG", speechFallback: "sw-KE" },
  { code: "nyn", name: "Runyankore", nativeName: "Runyankore", spokenIn: "Western (Ankole)", google: "cgg", sunbird: "nyn", speech: "nyn-UG", speechFallback: "sw-KE" },
  { code: "cgg", name: "Rukiga", nativeName: "Rukiga", spokenIn: "South-Western (Kigezi)", google: "cgg", speech: "cgg-UG", speechFallback: "sw-KE" },
  { code: "xog", name: "Lusoga", nativeName: "Olusoga", spokenIn: "Eastern (Busoga)", speech: "xog-UG", speechFallback: "sw-KE" },
  { code: "ach", name: "Acholi", nativeName: "Leb Acoli", spokenIn: "Northern (Acholi)", google: "ach", sunbird: "ach", speech: "ach-UG", speechFallback: "en-US" },
  { code: "laj", name: "Lango", nativeName: "Leb Lango", spokenIn: "Northern (Lango)", speech: "laj-UG", speechFallback: "en-US" },
  { code: "teo", name: "Ateso", nativeName: "Ateso", spokenIn: "Eastern (Teso)", sunbird: "teo", speech: "teo-UG", speechFallback: "en-US" },
  { code: "lgg", name: "Lugbara", nativeName: "Lugbarati", spokenIn: "West Nile", sunbird: "lgg", speech: "lgg-UG", speechFallback: "en-US" },
  { code: "alz", name: "Alur", nativeName: "Dho Alur", spokenIn: "West Nile (Nebbi)", google: "alz", speech: "alz-UG", speechFallback: "en-US" },
  { code: "ttj", name: "Rutooro", nativeName: "Rutooro", spokenIn: "Western (Tooro)", speech: "ttj-UG", speechFallback: "sw-KE" },
  { code: "nyo", name: "Runyoro", nativeName: "Runyoro", spokenIn: "Western (Bunyoro)", speech: "nyo-UG", speechFallback: "sw-KE" },
  { code: "myx", name: "Lumasaba (Lugisu)", nativeName: "Lumasaaba", spokenIn: "Eastern (Bugisu)", speech: "myx-UG", speechFallback: "sw-KE" },
  { code: "rw", name: "Rufumbira", nativeName: "Ikinyarwanda", spokenIn: "South-Western (Kisoro)", google: "rw", speech: "rw-RW", speechFallback: "sw-KE" },
];

export function getLanguage(code: string | null | undefined): AppLanguage {
  return APP_LANGUAGES.find((l) => l.code === code) || APP_LANGUAGES[0];
}

/** Whether a free (no-key) translation provider exists for this language */
export function hasFreeProvider(lang: AppLanguage): boolean {
  return Boolean(lang.google);
}
