"use client";

// UG Made — Admin: all orders, live. Adjust status, payment reference, delivery fee, notes; assign a boda rider.

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, MessageCircle, MapPin, RefreshCw, Save } from "lucide-react";
import { formatUGX } from "@/lib/utils/formatters";
import { createClient } from "@/lib/supabase/client";
import {
  DbOrder,
  ORDER_STATUS_LABELS,
  OrderStatus,
  RiderProfile,
  fetchAllOrders,
  fetchRiders,
  subscribeToOrders,
  updateOrder,
} from "@/lib/data/orderService";

const STATUS_COLORS: Record<OrderStatus, string> = {
  awaiting_payment: "bg-amber-100 text-amber-800",
  confirmed: "bg-blue-100 text-blue-800",
  assigned: "bg-purple-100 text-purple-800",
  picked_up: "bg-indigo-100 text-indigo-800",
  delivered: "bg-emerald-100 text-emerald-800",
  cancelled: "bg-gray-200 text-gray-600",
};

const input = "w-full px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-emerald-700 bg-white";

type Draft = { status: OrderStatus; payment_reference: string; rider_id: string; delivery_fee_ugx: number; admin_note: string };

function OrderCard({
  order,
  customer,
  riders,
  onSaved,
}: {
  order: DbOrder;
  customer?: { full_name: string; phone: string };
  riders: RiderProfile[];
  onSaved: (o: DbOrder) => void;
}) {
  const initial: Draft = {
    status: order.status,
    payment_reference: order.payment_reference || "",
    rider_id: order.rider_id || "",
    delivery_fee_ugx: order.delivery_fee_ugx || 0,
    admin_note: order.admin_note || "",
  };
  const [draft, setDraft] = useState<Draft>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep in sync with live updates (e.g. the customer just sent a TID)
  useEffect(() => {
    setDraft({
      status: order.status,
      payment_reference: order.payment_reference || "",
      rider_id: order.rider_id || "",
      delivery_fee_ugx: order.delivery_fee_ugx || 0,
      admin_note: order.admin_note || "",
    });
  }, [order.status, order.payment_reference, order.rider_id, order.delivery_fee_ugx, order.admin_note]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const discount = order.discount_ugx || 0;
  const newTotal = order.subtotal_ugx - discount + (Number(draft.delivery_fee_ugx) || 0);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const patch: Partial<DbOrder> = {
        status: draft.status,
        payment_reference: draft.payment_reference.trim() || null,
        rider_id: draft.rider_id || null,
        delivery_fee_ugx: Math.max(0, Math.round(Number(draft.delivery_fee_ugx) || 0)),
        total_ugx: newTotal,
        admin_note: draft.admin_note.trim() || null,
      };
      if (draft.payment_reference.trim() && !order.paid_at) patch.paid_at = new Date().toISOString();
      onSaved(await updateOrder(order.id, patch));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <li className="border border-gray-200 rounded-xl p-3 sm:p-4 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-black text-gray-900">{order.order_number}</p>
          <p className="text-[11px] text-gray-500">
            {customer?.full_name || "Customer"} {customer?.phone ? `· ${customer.phone}` : ""} · {new Date(order.created_at).toLocaleString()}
          </p>
        </div>
        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS_COLORS[order.status]}`}>{ORDER_STATUS_LABELS[order.status]}</span>
      </div>

      <ul className="mt-2 text-xs text-gray-700 space-y-0.5">
        {order.items.map((it, i) => (
          <li key={i} className="flex justify-between gap-2">
            <span className="truncate">
              {it.quantity}× {it.name} <span className="text-gray-400">({it.purchase_type})</span>
            </span>
            <span className="shrink-0">{formatUGX(it.total_price_ugx)}</span>
          </li>
        ))}
      </ul>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
        <label className="col-span-2 sm:col-span-1">
          <span className="block text-[10px] font-bold text-gray-500 mb-0.5">Status</span>
          <select className={input} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as OrderStatus })}>
            {(Object.keys(ORDER_STATUS_LABELS) as OrderStatus[]).map((s) => (
              <option key={s} value={s}>
                {ORDER_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 sm:col-span-1">
          <span className="block text-[10px] font-bold text-gray-500 mb-0.5">Boda rider</span>
          <select className={input} value={draft.rider_id} onChange={(e) => setDraft({ ...draft, rider_id: e.target.value })}>
            <option value="">Not assigned</option>
            {riders.map((r) => (
              <option key={r.id} value={r.id}>
                {r.full_name} {r.phone ? `(${r.phone})` : ""}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="block text-[10px] font-bold text-gray-500 mb-0.5">Payment ref (TID)</span>
          <input className={input} value={draft.payment_reference} onChange={(e) => setDraft({ ...draft, payment_reference: e.target.value })} placeholder="—" />
        </label>
        <label>
          <span className="block text-[10px] font-bold text-gray-500 mb-0.5">Delivery fee (UGX)</span>
          <input type="number" min={0} className={input} value={draft.delivery_fee_ugx} onChange={(e) => setDraft({ ...draft, delivery_fee_ugx: Number(e.target.value) })} />
        </label>
        <label className="col-span-2 sm:col-span-4">
          <span className="block text-[10px] font-bold text-gray-500 mb-0.5">Note (only you see this)</span>
          <input className={input} value={draft.admin_note} onChange={(e) => setDraft({ ...draft, admin_note: e.target.value })} placeholder="e.g. customer asked for evening delivery" />
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
        <p className="text-xs text-gray-600">
          Total: <strong className="text-gray-900">{formatUGX(newTotal)}</strong>
          {discount > 0 && <span className="text-gray-400"> (discount {formatUGX(discount)})</span>}
        </p>
        <div className="flex gap-1.5">
          <Link href={`/chat?c=${order.customer_id}`} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-[11px] font-bold text-gray-800">
            <MessageCircle size={13} /> Chat
          </Link>
          <Link href={`/track?order=${order.id}`} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-300 text-[11px] font-bold text-gray-800">
            <MapPin size={13} /> Track
          </Link>
          <button
            onClick={save}
            disabled={!dirty || saving}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 disabled:opacity-40 text-white text-[11px] font-black"
          >
            {saving ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />} Save
          </button>
        </div>
      </div>
      {error && <p className="mt-2 text-[11px] text-red-700">{error}</p>}
    </li>
  );
}

export function OrdersManager() {
  const [orders, setOrders] = useState<DbOrder[]>([]);
  const [riders, setRiders] = useState<RiderProfile[]>([]);
  const [customers, setCustomers] = useState<Record<string, { full_name: string; phone: string }>>({});
  const [filter, setFilter] = useState<OrderStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadCustomers = useCallback(async (list: DbOrder[]) => {
    const ids = [...new Set(list.map((o) => o.customer_id))];
    if (!ids.length) return;
    const { data } = await createClient().from("profiles").select("id, full_name, phone").in("id", ids);
    setCustomers((prev) => {
      const next = { ...prev };
      (data || []).forEach((p: { id: string; full_name: string | null; phone: string | null }) => {
        next[p.id] = { full_name: p.full_name || "Customer", phone: p.phone || "" };
      });
      return next;
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [o, r] = await Promise.all([fetchAllOrders(), fetchRiders()]);
      setOrders(o);
      setRiders(r);
      setError(null);
      loadCustomers(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load orders.");
    } finally {
      setLoading(false);
    }
  }, [loadCustomers]);

  useEffect(() => {
    load();
    return subscribeToOrders(null, (o) => {
      setOrders((list) => {
        const i = list.findIndex((x) => x.id === o.id);
        return i === -1 ? [o, ...list] : list.map((x) => (x.id === o.id ? o : x));
      });
      loadCustomers([o]);
    });
  }, [load, loadCustomers]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders.length };
    orders.forEach((o) => (c[o.status] = (c[o.status] || 0) + 1));
    return c;
  }, [orders]);

  const visible = filter === "all" ? orders : orders.filter((o) => o.status === filter);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-base font-black text-gray-900">Orders</h2>
        <button onClick={load} className="p-2 rounded-lg border border-gray-300 hover:bg-gray-50" aria-label="Reload orders">
          <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-2 mb-3">
        {(["all", ...Object.keys(ORDER_STATUS_LABELS)] as (OrderStatus | "all")[]).map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border ${
              filter === s ? "bg-emerald-700 text-white border-emerald-700" : "bg-white text-gray-700 border-gray-300"
            }`}
          >
            {s === "all" ? "All" : ORDER_STATUS_LABELS[s]} ({counts[s] || 0})
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 mb-3">{error}</p>}
      {riders.length === 0 && !loading && !error && (
        <p className="text-[11px] text-gray-500 mb-3">Tip: create boda rider logins in the Riders tab to assign deliveries.</p>
      )}

      {loading && !orders.length ? (
        <div className="flex justify-center py-10 text-gray-400">
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : visible.length === 0 ? (
        <p className="text-xs text-gray-500 text-center py-10">No orders here yet.</p>
      ) : (
        <ul className="space-y-3">
          {visible.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              customer={customers[o.customer_id]}
              riders={riders}
              onSaved={(saved) => setOrders((list) => list.map((x) => (x.id === saved.id ? saved : x)))}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
