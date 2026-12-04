"use client";

// ShopUg — Track an order live: status, rider details and the rider's position on a map.
// Customer: while the order is on its way, their phone's live GPS is shared so the rider can find them.
// Admin: opens the same page from Orders to follow the rider, and can chat with the rider or customer.

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Phone, MessageCircle, Loader2, CheckCircle2, Circle, LocateFixed } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatUGX } from "@/lib/utils/formatters";
import {
  DbOrder,
  ORDER_STATUS_LABELS,
  RiderLocation,
  fetchContact,
  fetchOrder,
  fetchRiderLocation,
  shareCustomerLocation,
  subscribeToOrders,
  subscribeToRiderLocation,
} from "@/lib/data/orderService";
import type { MapMarker } from "@/components/map/LiveMap";

const LiveMap = dynamic(() => import("@/components/map/LiveMap").then((m) => m.LiveMap), {
  ssr: false,
  loading: () => <div className="w-full h-full bg-gray-100 animate-pulse" />,
});

const STEPS: { key: DbOrder["status"]; label: string }[] = [
  { key: "awaiting_payment", label: "Order placed" },
  { key: "confirmed", label: "Payment confirmed" },
  { key: "assigned", label: "Rider assigned" },
  { key: "picked_up", label: "On the way" },
  { key: "delivered", label: "Delivered" },
];

const CUSTOMER_SEND_MS = 8000; // live GPS: send the customer's position at most every 8 seconds

function minutesAgo(iso: string): string {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  return m <= 0 ? "just now" : m === 1 ? "1 minute ago" : `${m} minutes ago`;
}

function TrackContent() {
  const router = useRouter();
  const orderId = useSearchParams().get("order") || "";
  const { user, loading: authLoading, isAdmin } = useAuth();
  const [order, setOrder] = useState<DbOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rider, setRider] = useState<{ full_name: string; phone: string } | null>(null);
  const [location, setLocation] = useState<RiderLocation | null>(null);
  const [, setTick] = useState(0);

  // Must be signed in (orders are private)
  useEffect(() => {
    if (!authLoading && !user) router.replace(`/signin?next=${encodeURIComponent(`/track?order=${orderId}`)}`);
  }, [authLoading, user, router, orderId]);

  // Load the order and follow its changes live
  useEffect(() => {
    if (!user || !orderId) return;
    let active = true;
    fetchOrder(orderId)
      .then((o) => {
        if (!active) return;
        setOrder(o);
        if (!o) setError("We couldn't find this order.");
      })
      .catch((e) => active && setError(e.message))
      .finally(() => active && setLoading(false));
    const unsubscribe = subscribeToOrders(orderId, (o) => setOrder(o));
    return () => {
      active = false;
      unsubscribe();
    };
  }, [user, orderId]);

  // Rider details + live position
  const riderId = order?.rider_id || null;
  const tracking = order && ["assigned", "picked_up"].includes(order.status);
  useEffect(() => {
    if (!riderId) {
      setRider(null);
      setLocation(null);
      return;
    }
    fetchContact(riderId).then(setRider).catch(() => {});
    if (!tracking) return;
    fetchRiderLocation(riderId).then(setLocation).catch(() => {});
    return subscribeToRiderLocation(riderId, setLocation);
  }, [riderId, tracking]);

  // Customer's live GPS while the order is on its way (the rider sees it on their map)
  const isOwner = Boolean(order && user && order.customer_id === user.id);
  const onTheWay = Boolean(order && ["assigned", "picked_up"].includes(order.status));
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [shareOff, setShareOffState] = useState(false);
  const [resumeTick, setResumeTick] = useState(0);
  const shareOffKey = `ugm_share_off_${orderId}`;
  // Remember "Stop" for this order, so reopening the page respects it
  useEffect(() => {
    try {
      setShareOffState(localStorage.getItem(shareOffKey) === "1");
    } catch {
      // ignore
    }
  }, [shareOffKey]);
  const setShareOff = (off: boolean) => {
    setShareOffState(off);
    try {
      if (off) localStorage.setItem(shareOffKey, "1");
      else localStorage.removeItem(shareOffKey);
    } catch {
      // ignore
    }
  };
  // Coming back to the page: phones stop GPS for pages in the background, so start it again
  useEffect(() => {
    const onVisible = () => document.visibilityState === "visible" && setResumeTick((n) => n + 1);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, []);
  const [shareError, setShareError] = useState<string | null>(null);
  const lastSentRef = useRef(0);
  const sharingMine = isOwner && onTheWay && !shareOff;
  useEffect(() => {
    if (!sharingMine || !order || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = order.id;
    setShareError(null);
    lastSentRef.current = 0; // send the first fix straight away
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setMyPos(here);
        const now = Date.now();
        if (now - lastSentRef.current < CUSTOMER_SEND_MS) return;
        lastSentRef.current = now;
        shareCustomerLocation(id, here.lat, here.lng).catch(() => {});
      },
      (err) =>
        setShareError(
          err.code === err.PERMISSION_DENIED
            ? "Location is blocked — allow location so your rider can find you."
            : "Can't get your location right now."
        ),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [sharingMine, order?.id, resumeTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh "updated x minutes ago"
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);

  const markers = useMemo<MapMarker[]>(() => {
    const list: MapMarker[] = [];
    if (tracking && location) list.push({ id: "rider", lat: location.lat, lng: location.lng, kind: "rider", label: rider?.full_name || "Rider" });
    const dest = sharingMine && myPos ? myPos : order?.delivery_lat != null && order?.delivery_lng != null ? { lat: order.delivery_lat, lng: order.delivery_lng } : null;
    if (dest) list.push({ id: "home", lat: dest.lat, lng: dest.lng, kind: "destination", label: isOwner ? "You" : "Customer" });
    return list;
  }, [tracking, location, order?.delivery_lat, order?.delivery_lng, rider?.full_name, sharingMine, myPos, isOwner]);

  const stepIndex = order ? STEPS.findIndex((s) => s.key === order.status) : -1;

  return (
    <div className="min-h-[100dvh] bg-gray-50 flex flex-col">
      <header className="sticky top-0 z-30 bg-[#075E54] text-white px-3 py-3 flex items-center gap-2 shadow-md">
        <button onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))} className="p-1 rounded-full hover:bg-black/15" aria-label="Go back">
          <ArrowLeft size={20} />
        </button>
        <div className="min-w-0">
          <h1 className="font-bold text-base leading-tight">{order && !isOwner ? "Track order" : "Track your order"}</h1>
          <p className="text-[11px] text-emerald-100 truncate">{order ? order.order_number : "Loading…"}</p>
        </div>
      </header>

      {loading || authLoading ? (
        <div className="flex-1 flex items-center justify-center text-gray-400">
          <Loader2 size={22} className="animate-spin" />
        </div>
      ) : error || !order ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
          <p className="text-sm text-gray-700">{error || "Order not found."}</p>
          <Link href="/" className="mt-3 px-4 py-2 bg-emerald-700 text-white text-xs font-bold rounded-lg">
            Back to shopping
          </Link>
        </div>
      ) : (
        <main className="flex-1 w-full max-w-2xl mx-auto">
          {/* Map */}
          <div className="relative h-[45vh] min-h-[260px] bg-gray-100">
            {markers.length ? (
              <LiveMap markers={markers} />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-center px-6 text-sm text-gray-500">
                {order.status === "delivered"
                  ? "Your order has been delivered."
                  : order.rider_id
                  ? "Waiting for the rider's live location…"
                  : "The map will show the boda rider once one is assigned."}
              </div>
            )}
            {tracking && location && (
              <span className="absolute top-3 left-3 z-[400] bg-white/95 text-[11px] font-bold text-gray-800 px-2.5 py-1 rounded-full shadow">
                {location.is_sharing ? "🟢 Live" : "⚪ Paused"} · updated {minutesAgo(location.updated_at)}
              </span>
            )}
          </div>

          <div className="p-4 space-y-4">
            {/* Customer's live location for the rider */}
            {isOwner && onTheWay && (
              <div className={`rounded-2xl p-3.5 border flex items-center gap-3 ${sharingMine ? "bg-emerald-50 border-emerald-200" : "bg-white border-gray-200"}`}>
                <LocateFixed size={20} className={sharingMine ? "text-emerald-700 shrink-0" : "text-gray-400 shrink-0"} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-900">{sharingMine ? "Sharing your live location with the rider" : "Your location is not shared"}</p>
                  <p className="text-[11px] text-gray-500">{shareError || (sharingMine ? "Updates while this page is open — it carries on when you come back." : "Turn it on so your rider can find you.")}</p>
                </div>
                <button
                  onClick={() => setShareOff(!shareOff)}
                  className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold ${sharingMine ? "border border-gray-300 text-gray-700 bg-white" : "bg-emerald-700 text-white"}`}
                >
                  {sharingMine ? "Stop" : "Share my location"}
                </button>
              </div>
            )}

            {/* Rider */}
            {rider && (
              <div className="bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-emerald-100 flex items-center justify-center text-xl">🏍️</div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black text-gray-900 truncate">{rider.full_name || "Your rider"}</p>
                  <p className="text-xs text-gray-500">{isOwner ? "Your boda rider" : "Boda rider"}</p>
                </div>
                {rider.phone && (
                  <a href={`tel:${rider.phone.replace(/\s/g, "")}`} className="p-2.5 rounded-full bg-emerald-700 text-white" aria-label="Call rider">
                    <Phone size={17} />
                  </a>
                )}
              </div>
            )}

            {/* Progress */}
            <div className="bg-white border border-gray-200 rounded-2xl p-4">
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">
                {order.status === "cancelled" ? "Order cancelled" : ORDER_STATUS_LABELS[order.status]}
              </p>
              {order.status !== "cancelled" && (
                <ol className="space-y-2.5">
                  {STEPS.map((step, i) => {
                    const done = i <= stepIndex;
                    return (
                      <li key={step.key} className="flex items-center gap-2.5 text-sm">
                        {done ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Circle size={18} className="text-gray-300" />}
                        <span className={done ? "font-semibold text-gray-900" : "text-gray-400"}>{step.label}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>

            {/* Items */}
            <div className="bg-white border border-gray-200 rounded-2xl p-4 text-sm">
              <ul className="space-y-1.5">
                {order.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className="text-gray-700 min-w-0 truncate">
                      {it.quantity}× {it.name}
                    </span>
                    <span className="font-semibold text-gray-900 shrink-0">{formatUGX(it.total_price_ugx)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between border-t border-gray-100 mt-3 pt-3 font-black text-gray-900">
                <span>Total</span>
                <span>{formatUGX(order.total_ugx)}</span>
              </div>
              {order.payment_reference && <p className="text-[11px] text-gray-500 mt-1">Payment reference: {order.payment_reference}</p>}
            </div>

            {isAdmin && !isOwner ? (
              <div className="grid grid-cols-2 gap-2">
                <Link href={`/chat?c=${encodeURIComponent(order.customer_id)}`} className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#075E54] text-white text-sm font-black">
                  <MessageCircle size={17} /> Chat customer
                </Link>
                {order.rider_id ? (
                  <Link href={`/chat?c=${encodeURIComponent(order.rider_id)}`} className="flex items-center justify-center gap-2 py-3 rounded-xl bg-[#075E54] text-white text-sm font-black">
                    <MessageCircle size={17} /> Chat rider
                  </Link>
                ) : (
                  <span className="flex items-center justify-center py-3 rounded-xl border border-gray-200 text-xs text-gray-400">No rider yet</span>
                )}
              </div>
            ) : (
              <Link href="/chat" className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-[#075E54] text-white text-sm font-black">
                <MessageCircle size={17} /> Chat with ShopUg
              </Link>
            )}
          </div>
        </main>
      )}
    </div>
  );
}

export default function TrackPage() {
  return (
    <Suspense fallback={null}>
      <TrackContent />
    </Suspense>
  );
}
