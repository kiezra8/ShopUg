"use client";

// UG Made — Boda rider screen: share live GPS location and manage assigned deliveries.
// Keep this screen open while delivering (phones pause GPS for websites in the background).

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut, MapPin, Navigation, Phone, Package, CheckCircle2, Radio } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatUGX } from "@/lib/utils/formatters";
import {
  DbOrder,
  ORDER_STATUS_LABELS,
  directionsUrl,
  fetchContact,
  fetchRiderOrders,
  riderUpdateOrder,
  shareRiderLocation,
  stopSharingLocation,
  subscribeToOrders,
} from "@/lib/data/orderService";

const SHARING_KEY = "ugm_rider_sharing";
const MIN_SEND_MS = 5000; // send at most every 5 seconds

type WakeLockSentinelLike = { release: () => Promise<void> };

export default function RiderPage() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [orders, setOrders] = useState<DbOrder[]>([]);
  const [contacts, setContacts] = useState<Record<string, { full_name: string; phone: string }>>({});
  const [loadingOrders, setLoadingOrders] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [gpsInfo, setGpsInfo] = useState<{ accuracy: number; sentAt: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const watchRef = useRef<number | null>(null);
  const lastSentRef = useRef(0);
  const wakeRef = useRef<WakeLockSentinelLike | null>(null);

  const isRider = user?.role === "rider";

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace("/signin?next=/rider");
  }, [loading, user, router]);

  const loadOrders = useCallback(async () => {
    if (!user) return;
    try {
      const list = await fetchRiderOrders(user.id);
      setOrders(list);
      setError(null);
      const missing = [...new Set(list.map((o) => o.customer_id))];
      const entries = await Promise.all(missing.map(async (id) => [id, await fetchContact(id)] as const));
      setContacts((prev) => {
        const next = { ...prev };
        entries.forEach(([id, c]) => c && (next[id] = c));
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load your deliveries.");
    } finally {
      setLoadingOrders(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isRider) return;
    loadOrders();
    return subscribeToOrders(null, () => loadOrders());
  }, [isRider, loadOrders]);

  const keepScreenOn = async () => {
    try {
      const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } }).wakeLock;
      if (wl) wakeRef.current = await wl.request("screen");
    } catch {
      // not supported — fine
    }
  };

  const startSharing = useCallback(() => {
    if (!user || watchRef.current !== null) return;
    if (!navigator.geolocation) {
      setGpsError("This phone's browser can't share location.");
      return;
    }
    setGpsError(null);
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        if (now - lastSentRef.current < MIN_SEND_MS) return;
        lastSentRef.current = now;
        shareRiderLocation(user.id, pos).catch(() => {});
        setGpsInfo({ accuracy: Math.round(pos.coords.accuracy), sentAt: now });
      },
      (err) => {
        setGpsError(
          err.code === err.PERMISSION_DENIED
            ? "Location is blocked. Allow location for this site in your browser settings."
            : "Can't get your location right now. Move to an open area."
        );
      },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 }
    );
    setSharing(true);
    keepScreenOn();
    try {
      localStorage.setItem(SHARING_KEY, "1");
    } catch {
      // ignore
    }
  }, [user]);

  const stopSharing = useCallback(() => {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    watchRef.current = null;
    setSharing(false);
    wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
    if (user) stopSharingLocation(user.id).catch(() => {});
    try {
      localStorage.removeItem(SHARING_KEY);
    } catch {
      // ignore
    }
  }, [user]);

  // Resume sharing automatically if the rider was sharing before
  useEffect(() => {
    if (!isRider) return;
    let was = false;
    try {
      was = localStorage.getItem(SHARING_KEY) === "1";
    } catch {
      // ignore
    }
    if (was) startSharing();
    // Screen lock drops the wake lock — take it again when the rider comes back
    const onVisible = () => document.visibilityState === "visible" && watchRef.current !== null && keepScreenOn();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    };
  }, [isRider, startSharing]);

  const advance = async (order: DbOrder, status: "picked_up" | "delivered") => {
    setBusyId(order.id);
    try {
      await riderUpdateOrder(order.id, status);
      await loadOrders();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Couldn't update the order.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center text-gray-400">
        <Loader2 size={22} className="animate-spin" />
      </div>
    );
  }

  if (!isRider) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-lg font-black text-gray-900">Riders only</h1>
        <p className="text-sm text-gray-500 mt-1">Sign in with the rider login given to you by UG Made.</p>
        <button onClick={() => logout().then(() => router.replace("/signin?next=/rider"))} className="mt-4 px-4 py-2 bg-emerald-700 text-white text-xs font-bold rounded-lg">
          Sign in as a rider
        </button>
      </div>
    );
  }

  const active = orders.filter((o) => o.status === "assigned" || o.status === "picked_up");
  const done = orders.filter((o) => o.status === "delivered").slice(0, 10);

  return (
    <div className="min-h-[100dvh] bg-gray-50">
      <header className="sticky top-0 z-30 bg-[#075E54] text-white px-4 py-3 flex items-center justify-between shadow-md">
        <div className="min-w-0">
          <h1 className="font-black text-base leading-tight">UG Made Rider</h1>
          <p className="text-[11px] text-emerald-100 truncate">{user.full_name}</p>
        </div>
        <button
          onClick={() => {
            stopSharing();
            logout().then(() => router.replace("/signin?next=/rider"));
          }}
          className="flex items-center gap-1 text-xs font-bold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg"
        >
          <LogOut size={14} /> Sign out
        </button>
      </header>

      <main className="max-w-xl mx-auto p-4 space-y-4">
        {/* Live location */}
        <section className={`rounded-2xl p-4 border ${sharing ? "bg-emerald-50 border-emerald-200" : "bg-white border-gray-200"}`}>
          <div className="flex items-center gap-3">
            <div className={`w-11 h-11 rounded-full flex items-center justify-center ${sharing ? "bg-emerald-600 text-white animate-pulse" : "bg-gray-100 text-gray-500"}`}>
              <Radio size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-black text-gray-900">{sharing ? "Sharing your live location" : "Location sharing is off"}</p>
              <p className="text-xs text-gray-600">
                {sharing
                  ? gpsInfo
                    ? `Accurate to about ${gpsInfo.accuracy} m · sent ${new Date(gpsInfo.sentAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
                    : "Finding your position…"
                  : "Turn it on while delivering so customers can follow you."}
              </p>
            </div>
          </div>
          {gpsError && <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{gpsError}</p>}
          <button
            onClick={sharing ? stopSharing : startSharing}
            className={`mt-3 w-full py-3 rounded-xl text-sm font-black ${sharing ? "bg-white border border-red-300 text-red-600" : "bg-emerald-700 text-white"}`}
          >
            {sharing ? "Stop sharing location" : "Start sharing location"}
          </button>
          <p className="mt-2 text-[11px] text-gray-500 text-center">Keep this screen open while delivering.</p>
        </section>

        {/* Active deliveries */}
        <section>
          <h2 className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2">My deliveries</h2>
          {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mb-2">{error}</p>}
          {loadingOrders ? (
            <div className="flex justify-center py-8 text-gray-400">
              <Loader2 size={20} className="animate-spin" />
            </div>
          ) : active.length === 0 ? (
            <p className="text-sm text-gray-500 bg-white border border-gray-200 rounded-2xl p-6 text-center">No deliveries assigned right now.</p>
          ) : (
            <ul className="space-y-3">
              {active.map((o) => {
                const c = contacts[o.customer_id];
                return (
                  <li key={o.id} className="bg-white border border-gray-200 rounded-2xl p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black text-gray-900">{o.order_number}</span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{ORDER_STATUS_LABELS[o.status]}</span>
                    </div>
                    <p className="text-sm text-gray-800 mt-1.5">{c?.full_name || "Customer"}</p>
                    <p className="text-xs text-gray-500 flex items-center gap-1">
                      <Package size={13} /> {o.items.reduce((n, it) => n + it.quantity, 0)} item(s) · {formatUGX(o.total_ugx)}
                    </p>
                    {o.delivery_note && <p className="text-xs text-gray-600 mt-1">📝 {o.delivery_note}</p>}

                    <div className="grid grid-cols-2 gap-2 mt-3">
                      {c?.phone ? (
                        <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-gray-300 text-xs font-bold text-gray-800">
                          <Phone size={14} /> Call
                        </a>
                      ) : (
                        <span className="flex items-center justify-center py-2 rounded-lg border border-gray-200 text-xs text-gray-400">No phone</span>
                      )}
                      {o.delivery_lat != null && o.delivery_lng != null ? (
                        <a
                          href={directionsUrl(o.delivery_lat, o.delivery_lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-gray-300 text-xs font-bold text-gray-800"
                        >
                          <Navigation size={14} /> Directions
                        </a>
                      ) : (
                        <span className="flex items-center justify-center gap-1 py-2 rounded-lg border border-gray-200 text-xs text-gray-400">
                          <MapPin size={13} /> Call for location
                        </span>
                      )}
                    </div>

                    <button
                      onClick={() => advance(o, o.status === "assigned" ? "picked_up" : "delivered")}
                      disabled={busyId === o.id}
                      className="mt-2 w-full py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-black flex items-center justify-center gap-2"
                    >
                      {busyId === o.id ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                      {o.status === "assigned" ? "I've picked up the order" : "Mark as delivered"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {done.length > 0 && (
          <section>
            <h2 className="text-xs font-black text-gray-500 uppercase tracking-wider mb-2">Recently delivered</h2>
            <ul className="bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100">
              {done.map((o) => (
                <li key={o.id} className="px-4 py-2.5 flex justify-between text-xs">
                  <span className="font-bold text-gray-800">{o.order_number}</span>
                  <span className="text-gray-500">{new Date(o.updated_at).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
