// UG Made — Customer preferences & recommendations
// Nothing is recorded unless the customer accepts cookies. Preferences are kept on the device
// (for everyone who accepts) and, for signed-in customers, also saved to the database so the
// admin can see them and recommendations follow the customer across devices.

import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Product } from "@/types/marketplace";

export type ConsentChoice = "accepted" | "declined";
export type EventType = "product_view" | "category_view" | "search" | "cart_add" | "order";

export interface PrefEvent {
  type: EventType;
  productId?: string;
  categoryId?: string;
  query?: string;
  at?: number;
}

const CONSENT_KEY = "ugm_cookie_consent";
const EVENTS_KEY = "ugm_pref_events";
const MAX_EVENTS = 300;
export const PREFS_CHANGED_EVENT = "ugm-prefs-changed";

// ───────────── Consent (stored as a cookie + on the device) ─────────────

export function getConsent(): ConsentChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const v = localStorage.getItem(CONSENT_KEY);
    if (v === "accepted" || v === "declined") return v;
  } catch {
    // ignore
  }
  const m = document.cookie.match(/(?:^|;\s*)ugm_consent=(accepted|declined)/);
  return (m?.[1] as ConsentChoice) || null;
}

export async function setConsent(choice: ConsentChoice): Promise<void> {
  try {
    localStorage.setItem(CONSENT_KEY, choice);
  } catch {
    // ignore
  }
  document.cookie = `ugm_consent=${choice}; max-age=${60 * 60 * 24 * 365}; path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
  if (choice === "declined") {
    try {
      localStorage.removeItem(EVENTS_KEY);
    } catch {
      // ignore
    }
  }
  window.dispatchEvent(new Event(PREFS_CHANGED_EVENT));

  // Remember the choice on the customer's account (the admin can see it)
  if (!isSupabaseConfigured) return;
  const supabase = createClient();
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (uid) {
    await supabase
      .from("profiles")
      .update({ cookie_consent: choice === "accepted", consent_at: new Date().toISOString() })
      .eq("id", uid);
  }
}

// ───────────── Events ─────────────

function readEvents(): PrefEvent[] {
  try {
    return JSON.parse(localStorage.getItem(EVENTS_KEY) || "[]");
  } catch {
    return [];
  }
}

function writeEvents(list: PrefEvent[]) {
  try {
    localStorage.setItem(EVENTS_KEY, JSON.stringify(list.slice(-MAX_EVENTS)));
  } catch {
    // ignore
  }
}

/** Record something the customer did (only with consent) */
export function trackEvent(ev: PrefEvent): void {
  if (typeof window === "undefined" || getConsent() !== "accepted") return;
  const event = { ...ev, query: ev.query?.trim().slice(0, 120), at: Date.now() };
  if (event.type === "search" && !event.query) return;
  writeEvents([...readEvents(), event]);
  window.dispatchEvent(new Event(PREFS_CHANGED_EVENT));

  if (!isSupabaseConfigured) return;
  const supabase = createClient();
  supabase.auth.getSession().then(({ data }) => {
    const uid = data.session?.user.id;
    if (!uid) return;
    supabase
      .from("user_events")
      .insert({
        user_id: uid,
        event_type: event.type,
        product_id: event.productId || null,
        category_id: event.categoryId || null,
        query: event.query || null,
      })
      .then(() => {});
  });
}

/** After sign-in: bring the customer's saved preferences from other devices onto this one */
export async function syncPreferencesFromServer(): Promise<void> {
  if (!isSupabaseConfigured || getConsent() !== "accepted") return;
  const supabase = createClient();
  const { data: s } = await supabase.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) return;
  const { data } = await supabase
    .from("user_events")
    .select("event_type, product_id, category_id, query, created_at")
    .eq("user_id", uid)
    .order("created_at", { ascending: false })
    .limit(MAX_EVENTS);
  if (!data?.length) return;
  const server: PrefEvent[] = data.map((r) => ({
    type: r.event_type as EventType,
    productId: r.product_id || undefined,
    categoryId: r.category_id || undefined,
    query: r.query || undefined,
    at: new Date(r.created_at).getTime(),
  }));
  const local = readEvents();
  const seen = new Set(local.map((e) => `${e.type}|${e.productId}|${e.categoryId}|${e.query}|${e.at}`));
  const merged = [...local, ...server.filter((e) => !seen.has(`${e.type}|${e.productId}|${e.categoryId}|${e.query}|${e.at}`))]
    .sort((a, b) => (a.at || 0) - (b.at || 0));
  writeEvents(merged);
  window.dispatchEvent(new Event(PREFS_CHANGED_EVENT));
}

// ───────────── Preferences & recommendations ─────────────

const WEIGHTS: Record<EventType, number> = { product_view: 2, category_view: 1, search: 1, cart_add: 4, order: 5 };

export interface PreferenceSummary {
  categoryScores: Record<string, number>;
  productScores: Record<string, number>;
  recentSearches: string[];
  eventCount: number;
}

export function summarizeEvents(events: PrefEvent[], products: Product[] = []): PreferenceSummary {
  const categoryScores: Record<string, number> = {};
  const productScores: Record<string, number> = {};
  const now = Date.now();
  for (const e of events) {
    // Recent activity counts more (halves every 30 days)
    const age = e.at ? (now - e.at) / (30 * 86400000) : 0;
    const w = WEIGHTS[e.type] * Math.pow(0.5, Math.max(0, age));
    let cat = e.categoryId;
    if (e.productId) {
      productScores[e.productId] = (productScores[e.productId] || 0) + w;
      cat = cat || products.find((p) => p.id === e.productId)?.category_id;
    }
    if (cat) categoryScores[cat] = (categoryScores[cat] || 0) + w;
  }
  const recentSearches = [...new Set(events.filter((e) => e.type === "search" && e.query).reverse().map((e) => e.query!))].slice(0, 8);
  return { categoryScores, productScores, recentSearches, eventCount: events.length };
}

export function getMyPreferences(products: Product[] = []): PreferenceSummary {
  if (typeof window === "undefined" || getConsent() !== "accepted") {
    return { categoryScores: {}, productScores: {}, recentSearches: [], eventCount: 0 };
  }
  return summarizeEvents(readEvents(), products);
}

/** How much a product matches the customer's taste (0 = no signal) */
export function preferenceScore(p: Product, prefs: PreferenceSummary): number {
  const cat = prefs.categoryScores[p.category_id] || 0;
  const searchHit = prefs.recentSearches.some((q) => p.name.toLowerCase().includes(q.toLowerCase())) ? 2 : 0;
  return cat + searchHit + (prefs.productScores[p.id] || 0) * 0.3;
}

/** Products recommended for this customer, best first ([] until there is enough to go on) */
export function recommendProducts(products: Product[], prefs: PreferenceSummary, limit = 8): Product[] {
  if (prefs.eventCount < 2) return [];
  return products
    .map((p) => ({ p, score: preferenceScore(p, prefs) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.sales_count - a.p.sales_count)
    .slice(0, limit)
    .map((x) => x.p);
}
