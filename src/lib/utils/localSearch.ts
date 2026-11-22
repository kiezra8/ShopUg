// UG Made — Local-language product search
//
// Browser speech engines don't know Ugandan languages, so a spoken "engatto"
// often comes back as "in gatto", "engato" or "angatto". This module matches
// query words against each product's local names (set by the admin) using
// Bantu/Nilotic-aware phonetic normalisation + edit distance, so close
// mishearings still find the product.

import { Product } from "@/types/marketplace";

/** Phonetic key: collapses spelling & speech-recognition variation */
export function phoneticKey(word: string): string {
  let w = word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’'`ʼ-]/g, "")
    .replace(/[^a-zŋ]/g, "");
  if (!w) return "";
  w = w
    .replace(/ŋ/g, "ng")
    .replace(/r/g, "l") // l/r are interchangeable in Luganda, Runyankore, Lusoga…
    .replace(/ch|ky|c/g, "c")
    .replace(/gy|dj|j/g, "j")
    .replace(/ph/g, "f")
    .replace(/q/g, "k")
    .replace(/(.)\1+/g, "$1"); // emmwanyi → emwanyi, kaawa → kawa
  // Strip Bantu noun-class augment + nasal prefix: engatto → gato, emmeeza → meza (keep ≥3 chars)
  const stripped = w.replace(/^[aeio](?=[^aeiou])/, "").replace(/^[nm](?=[^aeiouy])/, "");
  return stripped.length >= 3 ? stripped : w;
}

function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** True when two words are the same word allowing for accent / mishearing */
export function soundsLike(a: string, b: string): boolean {
  const ka = phoneticKey(a);
  const kb = phoneticKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const minLen = Math.min(ka.length, kb.length);
  if (minLen < 4) return false; // very short words must match exactly
  if (minLen >= 4 && (ka.startsWith(kb) || kb.startsWith(ka))) return true;
  const allowed = minLen >= 7 ? 2 : 1;
  return editDistance(ka, kb) <= allowed;
}

const STOP_WORDS = new Set([
  "the", "and", "for", "uganda", "ugandan", "made", "local", "with", "want", "need", "buy", "show", "find", "please", "some", "any", "from",
  "njagala", "nnoonya", "noonya", "mpa", "mpe", "leeta", "kugula", "nkwagala",
  "nataka", "natafuta", "nipe", "lete", "kununua", "tafadhali",
  "ninkwenda", "ndikwenda", "mpaayo", "amito", "amitto",
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-zA-ZÀ-ɏŋ'’]+/)
    .map((t) => t.replace(/^['’]+|['’]+$/g, ""))
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

/** Candidate words: single tokens + adjacent pairs joined ("in gatto" → "ingatto") */
function candidateWords(tokens: string[]): string[] {
  const out = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) out.push(tokens[i] + tokens[i + 1]);
  return out;
}

function allLocalNames(p: Product): { word: string; lang: string; phrase: string }[] {
  const list: { word: string; lang: string; phrase: string }[] = [];
  Object.entries(p.local_names || {}).forEach(([lang, phrases]) =>
    phrases.forEach((phrase) => tokenize(phrase).forEach((word) => list.push({ word, lang, phrase })))
  );
  return list;
}

export interface LocalMatch {
  product: Product;
  score: number;
  /** Local phrase the user's words matched, e.g. "engatto" */
  matchedPhrase?: string;
  matchedLang?: string;
}

/**
 * Score products against a query.
 * @param query        what the user typed / said
 * @param extraEnglish optional English translation of the query (from AI)
 */
export function searchProducts(products: Product[], query: string, extraEnglish = ""): LocalMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return products.map((product) => ({ product, score: 0 }));

  const localTokens = candidateWords(tokenize(q));
  const englishTokens = [...new Set([...tokenize(q), ...tokenize(extraEnglish)])];
  const english = extraEnglish.trim().toLowerCase();

  const results: LocalMatch[] = [];
  for (const product of products) {
    let score = 0;
    let matchedPhrase: string | undefined;
    let matchedLang: string | undefined;

    const name = product.name.toLowerCase();
    const cat = (product.category_name || "").toLowerCase();
    const sub = (product.subcategory_name || "").toLowerCase();
    const desc = `${product.short_description} ${product.full_description}`.toLowerCase();
    const loc = `${product.production_location} ${product.district}`.toLowerCase();

    // Exact phrase hits
    if (name.includes(q)) score += 12;
    if (cat.includes(q) || sub.includes(q)) score += 8;
    if (english && (name.includes(english) || sub.includes(english))) score += 8;

    // English word hits
    for (const t of englishTokens) {
      if (name.includes(t)) score += 4;
      else if (sub.includes(t) || cat.includes(t)) score += 3;
      else if (desc.includes(t)) score += 1;
      else if (loc.includes(t)) score += 1;
    }

    // Local-language (phonetic) hits
    for (const local of allLocalNames(product)) {
      const hit = localTokens.some((t) => soundsLike(t, local.word));
      if (hit) {
        score += 10;
        if (!matchedPhrase) {
          matchedPhrase = local.phrase;
          matchedLang = local.lang;
        }
      }
    }

    if (score > 0) results.push({ product, score, matchedPhrase, matchedLang });
  }
  return results.sort((a, b) => b.score - a.score);
}
