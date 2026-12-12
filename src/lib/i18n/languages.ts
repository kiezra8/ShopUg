// ShopUg — Supported app languages
// English is the default. Every other language is a Ugandan local language
// (plus Kiswahili, Uganda's second official language).

export interface AppLanguage {
  /** Internal id, used for storage & <html lang> */
  code: string;
  /** English name */
  name: string;
  /** Name as speakers write it */
  nativeName: string;
  /** Short initials shown on the language button (e.g. "Eng") */
  short: string;
  /** Main region / communities where it is spoken */
  spokenIn: string;
  /** Google Translate code, if Google offers this language (free, no key needed) */
  google?: string;
  /**
   * Google doesn't offer this language, but a closely related one is understood by its speakers:
   * the app is translated with that language's wording (shown honestly in the language list).
   */
  googleNear?: { code: string; via: string };
  /** Sunbird AI (Ugandan NLP) language code — needs a Sunbird API key */
  sunbird?: string;
  /** Browser speech-recognition locale to try first */
  speech: string;
  /** Fallback recognition locale whose sound system is closest (Bantu → Swahili) */
  speechFallback: string;
}

export const DEFAULT_LANGUAGE = "en";

export const APP_LANGUAGES: AppLanguage[] = [
  { code: "en", name: "English", nativeName: "English", short: "Eng", spokenIn: "Nationwide", google: "en", sunbird: "eng", speech: "en-UG", speechFallback: "en-US" },
  { code: "lg", name: "Luganda", nativeName: "Oluganda", short: "Lug", spokenIn: "Central (Buganda)", google: "lg", sunbird: "lug", speech: "lg-UG", speechFallback: "sw-KE" },
  { code: "sw", name: "Swahili", nativeName: "Kiswahili", short: "Swa", spokenIn: "Nationwide", google: "sw", sunbird: "swa", speech: "sw-UG", speechFallback: "sw-KE" },
  { code: "nyn", name: "Runyankore", nativeName: "Runyankore", short: "Nyn", spokenIn: "Western (Ankole)", google: "cgg", sunbird: "nyn", speech: "nyn-UG", speechFallback: "sw-KE" },
  { code: "cgg", name: "Rukiga", nativeName: "Rukiga", short: "Kig", spokenIn: "South-Western (Kigezi)", google: "cgg", speech: "cgg-UG", speechFallback: "sw-KE" },
  { code: "xog", name: "Lusoga", nativeName: "Olusoga", short: "Sog", spokenIn: "Eastern (Busoga)", googleNear: { code: "lg", via: "Luganda" }, speech: "xog-UG", speechFallback: "sw-KE" },
  { code: "ach", name: "Acholi", nativeName: "Leb Acoli", short: "Ach", spokenIn: "Northern (Acholi)", google: "ach", sunbird: "ach", speech: "ach-UG", speechFallback: "en-US" },
  { code: "laj", name: "Lango", nativeName: "Leb Lango", short: "Lan", spokenIn: "Northern (Lango)", googleNear: { code: "ach", via: "Acholi" }, speech: "laj-UG", speechFallback: "en-US" },
  { code: "teo", name: "Ateso", nativeName: "Ateso", short: "Ate", spokenIn: "Eastern (Teso)", sunbird: "teo", speech: "teo-UG", speechFallback: "en-US" },
  { code: "lgg", name: "Lugbara", nativeName: "Lugbarati", short: "Lgb", spokenIn: "West Nile", sunbird: "lgg", speech: "lgg-UG", speechFallback: "en-US" },
  { code: "alz", name: "Alur", nativeName: "Dho Alur", short: "Alu", spokenIn: "West Nile (Nebbi)", google: "alz", speech: "alz-UG", speechFallback: "en-US" },
  { code: "ttj", name: "Rutooro", nativeName: "Rutooro", short: "Too", spokenIn: "Western (Tooro)", googleNear: { code: "cgg", via: "Runyankore-Rukiga" }, speech: "ttj-UG", speechFallback: "sw-KE" },
  { code: "nyo", name: "Runyoro", nativeName: "Runyoro", short: "Nyo", spokenIn: "Western (Bunyoro)", googleNear: { code: "cgg", via: "Runyankore-Rukiga" }, speech: "nyo-UG", speechFallback: "sw-KE" },
  { code: "myx", name: "Lumasaba (Lugisu)", nativeName: "Lumasaaba", short: "Mas", spokenIn: "Eastern (Bugisu)", speech: "myx-UG", speechFallback: "sw-KE" },
  { code: "rw", name: "Rufumbira", nativeName: "Ikinyarwanda", short: "Fum", spokenIn: "South-Western (Kisoro)", google: "rw", speech: "rw-RW", speechFallback: "sw-KE" },
];

export function getLanguage(code: string | null | undefined): AppLanguage {
  return APP_LANGUAGES.find((l) => l.code === code) || APP_LANGUAGES[0];
}

/** Whether a free (no-key) translation provider exists for this language */
export function hasFreeProvider(lang: AppLanguage): boolean {
  return Boolean(lang.google || lang.googleNear);
}

/** Google Translate code to use for this language (its own, or its close relative's) */
export function googleCodeFor(lang: AppLanguage): string | undefined {
  return lang.google || lang.googleNear?.code;
}
