"use client";

// UG Made — Admin: customers, their cookie choice, and what they like (from browsing, searches, cart & orders).

import React, { useEffect, useMemo, useState } from "react";
import { Loader2, ChevronDown, MessageCircle } from "lucide-react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { CATEGORIES } from "@/lib/data/store";
import { useProducts } from "@/context/ProductsContext";
import { EventType, PrefEvent, summarizeEvents } from "@/lib/personalization";

interface CustomerRow {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  cookie_consent: boolean | null;
  created_at: string;
}

function CustomerPrefs({ userId }: { userId: string }) {
  const { products } = useProducts();
  const [events, setEvents] = useState<PrefEvent[] | null>(null);

  useEffect(() => {
    createClient()
      .from("user_events")
      .select("event_type, product_id, category_id, query, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(300)
      .then(({ data }) =>
        setEvents(
          (data || []).map((r) => ({
            type: r.event_type as EventType,
            productId: r.product_id || undefined,
            categoryId: r.category_id || undefined,
            query: r.query || undefined,
            at: new Date(r.created_at).getTime(),
          }))
        )
      );
  }, [userId]);

  const summary = useMemo(() => (events ? summarizeEvents(events, products) : null), [events, products]);

  if (!events || !summary) {
    return (
      <div className="py-3 text-gray-400">
        <Loader2 size={16} className="animate-spin" />
      </div>
    );
  }
  if (!events.length) return <p className="text-xs text-gray-500 py-2">No activity recorded yet.</p>;

  const topCats = Object.entries(summary.categoryScores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, score]) => ({ name: CATEGORIES.find((c) => c.id === id)?.name || id, score }));
  const maxScore = topCats[0]?.score || 1;
  const topProducts = Object.entries(summary.productScores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([id]) => products.find((p) => p.id === id)?.name)
    .filter(Boolean);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3 text-xs">
      <div>
        <p className="font-bold text-gray-500 uppercase tracking-wider text-[10px] mb-1.5">Favourite categories</p>
        <ul className="space-y-1.5">
          {topCats.map((c) => (
            <li key={c.name}>
              <span className="text-gray-800">{c.name}</span>
              <div className="h-1.5 bg-gray-100 rounded-full mt-0.5">
                <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${Math.max(8, (c.score / maxScore) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <p className="font-bold text-gray-500 uppercase tracking-wider text-[10px] mb-1.5">Products they looked at</p>
        <ul className="space-y-0.5 text-gray-800">
          {topProducts.length ? topProducts.map((n) => <li key={n}>• {n}</li>) : <li className="text-gray-400">—</li>}
        </ul>
      </div>
      <div>
        <p className="font-bold text-gray-500 uppercase tracking-wider text-[10px] mb-1.5">Recent searches</p>
        <div className="flex flex-wrap gap-1">
          {summary.recentSearches.length ? (
            summary.recentSearches.map((q) => (
              <span key={q} className="px-2 py-0.5 bg-gray-100 rounded-full text-gray-700">
                {q}
              </span>
            ))
          ) : (
            <span className="text-gray-400">—</span>
          )}
        </div>
        <p className="mt-2 text-gray-500">{events.length} activities recorded</p>
      </div>
    </div>
  );
}

export function CustomersManager() {
  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  useEffect(() => {
    createClient()
      .from("profiles")
      .select("id, full_name, email, phone, cookie_consent, created_at")
      .eq("role", "customer")
      .order("created_at", { ascending: false })
      .limit(500)
      .then(({ data, error: err }) => {
        if (err) setError(err.message);
        setRows((data || []) as CustomerRow[]);
        setLoading(false);
      });
  }, []);

  const visible = rows.filter((r) => {
    const q = query.trim().toLowerCase();
    return !q || [r.full_name, r.email, r.phone].some((v) => (v || "").toLowerCase().includes(q));
  });
  const accepted = rows.filter((r) => r.cookie_consent).length;

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-base font-black text-gray-900">Customers ({rows.length})</h2>
        <span className="text-xs text-gray-500">{accepted} accepted cookies</span>
      </div>
      <p className="text-[11px] text-gray-500 mb-3">
        Preferences are only recorded for customers who accepted cookies. Recommendations on their home page come from this.
      </p>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search name, email or phone"
        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs mb-3 focus:outline-none focus:border-emerald-700"
      />
      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mb-3">{error}</p>}
      {loading ? (
        <div className="flex justify-center py-8 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : (
        <ul className="divide-y divide-gray-100">
          {visible.map((r) => (
            <li key={r.id}>
              <div className="flex items-center gap-3 py-2.5">
                <button onClick={() => setOpen(open === r.id ? null : r.id)} className="flex-1 min-w-0 flex items-center gap-3 text-left">
                  <div className="w-9 h-9 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-black text-sm shrink-0">
                    {(r.full_name || r.email || "?")[0].toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-gray-900 truncate">{r.full_name || "Customer"}</p>
                    <p className="text-[11px] text-gray-500 truncate">
                      {r.email} {r.phone ? `· ${r.phone}` : ""}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                      r.cookie_consent === true ? "bg-emerald-100 text-emerald-800" : r.cookie_consent === false ? "bg-gray-100 text-gray-600" : "bg-amber-50 text-amber-700"
                    }`}
                  >
                    {r.cookie_consent === true ? "Cookies on" : r.cookie_consent === false ? "Declined" : "Not asked"}
                  </span>
                  <ChevronDown size={15} className={`text-gray-400 shrink-0 transition ${open === r.id ? "rotate-180" : ""}`} />
                </button>
                <Link href={`/chat?c=${r.id}`} className="p-2 rounded-lg border border-gray-300 text-gray-700 shrink-0" aria-label={`Chat with ${r.full_name}`}>
                  <MessageCircle size={14} />
                </Link>
              </div>
              {open === r.id && <CustomerPrefs userId={r.id} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
