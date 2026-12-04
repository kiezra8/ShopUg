"use client";

// ShopUg — Admin: create boda rider logins (email + password), see riders live on a map,
// change their email or password, and chat with them.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Loader2, UserPlus, KeyRound, Copy, Check, Mail, MessageCircle } from "lucide-react";
import {
  RiderLocation,
  RiderProfile,
  createRider,
  fetchRiderLocations,
  fetchRiders,
  setRiderEmail,
  setRiderPassword,
  subscribeToRiderLocation,
} from "@/lib/data/orderService";
import type { MapMarker } from "@/components/map/LiveMap";

const LiveMap = dynamic(() => import("@/components/map/LiveMap").then((m) => m.LiveMap), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-gray-100 animate-pulse" />,
});

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-emerald-700 bg-white";
const ONLINE_MS = 2 * 60 * 1000;

function isOnline(loc?: RiderLocation): boolean {
  return Boolean(loc && loc.is_sharing && Date.now() - new Date(loc.updated_at).getTime() < ONLINE_MS);
}

export function RidersManager() {
  const [riders, setRiders] = useState<RiderProfile[]>([]);
  const [locations, setLocations] = useState<Record<string, RiderLocation>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", password: "" });
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<{ login: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    try {
      const [r, l] = await Promise.all([fetchRiders(), fetchRiderLocations()]);
      setRiders(r);
      setLocations(Object.fromEntries(l.map((x) => [x.rider_id, x])));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load riders.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const unsubscribe = subscribeToRiderLocation(null, (loc) => setLocations((prev) => ({ ...prev, [loc.rider_id]: loc })));
    const t = setInterval(() => setTick((n) => n + 1), 30000); // refresh "online" badges
    return () => {
      unsubscribe();
      clearInterval(t);
    };
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.password.length < 6) return setError("Password must be at least 6 characters.");
    setCreating(true);
    setError(null);
    try {
      const login = form.email.trim().toLowerCase().replace(/\s+/g, "");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(login)) {
        setCreating(false);
        return setError("Enter a valid email address for the rider.");
      }
      await createRider({ login, password: form.password, fullName: form.fullName.trim(), phone: form.phone.trim() });
      setCreated({ login, password: form.password });
      setForm({ fullName: "", phone: "", email: "", password: "" });
      load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't create the rider.");
    } finally {
      setCreating(false);
    }
  };

  const resetPassword = async (r: RiderProfile) => {
    const pw = prompt(`New password for ${r.full_name} (at least 6 characters):`);
    if (!pw) return;
    try {
      await setRiderPassword(r.id, pw);
      alert(`Password changed. Give ${r.full_name} the new password.`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Couldn't change the password.");
    }
  };

  const changeEmail = async (r: RiderProfile) => {
    const email = prompt(`New login email for ${r.full_name}:`, r.email.endsWith("@riders.ugmade.app") ? "" : r.email);
    if (!email) return;
    try {
      await setRiderEmail(r.id, email.trim());
      alert(`Email changed. ${r.full_name} now signs in with ${email.trim().toLowerCase()}.`);
      load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Couldn't change the email.");
    }
  };

  const markers = useMemo<MapMarker[]>(
    () =>
      riders
        .filter((r) => isOnline(locations[r.id]))
        .map((r) => ({ id: r.id, lat: locations[r.id].lat, lng: locations[r.id].lng, kind: "rider" as const, label: r.full_name })),
    [riders, locations]
  );

  const loginOf = (email: string) => email.replace(/@riders\.ugmade\.app$/, "");

  return (
    <div className="space-y-6">
      {/* Create a rider */}
      <form onSubmit={create} className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <h2 className="text-base font-black text-gray-900 flex items-center gap-2">
          <UserPlus size={18} className="text-emerald-700" /> Add a boda rider
        </h2>
        <p className="text-[11px] text-gray-500">
          Give the rider an email and password. They sign in on their phone with them; their live GPS location is shared automatically when they start a trip.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input className={input} required placeholder="Full name" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <input className={input} required type="tel" placeholder="Phone (customers can call)" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <input className={input} required type="email" placeholder="Email (rider signs in with this)" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoCapitalize="none" autoComplete="off" />
          <input className={input} required placeholder="Password (6+ characters)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <button type="submit" disabled={creating} className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black rounded-lg flex items-center gap-1.5">
          {creating && <Loader2 size={14} className="animate-spin" />} Create rider login
        </button>
        {created && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs">
            <p className="font-bold text-emerald-900">Rider created — give them these details:</p>
            <p className="mt-1 font-mono">Email: {created.login}</p>
            <p className="font-mono">Password: {created.password}</p>
            <p className="mt-1 text-emerald-800">They sign in at the Sign In page with this email and password.</p>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`ShopUg rider login\nEmail: ${created.login}\nPassword: ${created.password}`);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-emerald-300 font-bold text-emerald-800"
            >
              {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? "Copied" : "Copy details"}
            </button>
          </div>
        )}
        {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      </form>

      {/* Live map */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-base font-black text-gray-900">Riders on the map</h2>
          <span className="text-xs text-gray-500">{markers.length} online</span>
        </div>
        <div className="h-72 sm:h-96 relative">
          {markers.length ? (
            <LiveMap markers={markers} follow={false} />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-sm text-gray-500 px-6 text-center">
              No riders are sharing their location right now.
            </div>
          )}
        </div>
      </div>

      {/* List */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
        <h2 className="text-base font-black text-gray-900 mb-3">All riders ({riders.length})</h2>
        {loading ? (
          <div className="flex justify-center py-6 text-gray-400">
            <Loader2 size={20} className="animate-spin" />
          </div>
        ) : riders.length === 0 ? (
          <p className="text-xs text-gray-500">No riders yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {riders.map((r) => {
              const loc = locations[r.id];
              const online = isOnline(loc);
              return (
                <li key={r.id} className="py-2.5 flex items-center gap-3">
                  <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${online ? "bg-emerald-500" : "bg-gray-300"}`} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">{r.full_name}</p>
                    <p className="text-[11px] text-gray-500 truncate">
                      {r.email.endsWith("@riders.ugmade.app") ? "Login" : "Email"}: {loginOf(r.email)} {r.phone ? `· ${r.phone}` : ""} ·{" "}
                      {online ? "Online now" : loc ? `Last seen ${new Date(loc.updated_at).toLocaleString()}` : "Never shared location"}
                    </p>
                  </div>
                  <div className="shrink-0 flex flex-wrap justify-end gap-1.5">
                    <Link href={`/chat?c=${encodeURIComponent(r.id)}`} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#075E54] text-white text-[11px] font-bold">
                      <MessageCircle size={12} /> Chat
                    </Link>
                    <button onClick={() => changeEmail(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-[11px] font-bold text-gray-700">
                      <Mail size={12} /> Email
                    </button>
                    <button onClick={() => resetPassword(r)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-[11px] font-bold text-gray-700">
                      <KeyRound size={12} /> Password
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
