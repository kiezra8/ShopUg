"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { User, CreditCard, Info, LogOut, Trash2, Check, Loader2, Smartphone, Banknote, Package, MapPin, MessageCircle } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { PaymentMethod } from "@/types/marketplace";
import { formatUGX } from "@/lib/utils/formatters";
import { DbOrder, ORDER_STATUS_LABELS, fetchMyOrders, subscribeToOrders } from "@/lib/data/orderService";

/** The customer's orders with live status and a Track button */
function MyOrders() {
  const [orders, setOrders] = useState<DbOrder[] | null>(null);

  useEffect(() => {
    let active = true;
    const load = () =>
      fetchMyOrders()
        .then((list) => active && setOrders(list))
        .catch(() => active && setOrders([]));
    load();
    const unsubscribe = subscribeToOrders(null, () => load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
      <h2 className="text-base font-black text-gray-900 mb-3 flex items-center gap-2">
        <Package size={18} className="text-emerald-700" />
        My Orders
      </h2>
      {orders === null ? (
        <div className="py-4 text-gray-400">
          <Loader2 size={18} className="animate-spin" />
        </div>
      ) : orders.length === 0 ? (
        <p className="text-xs text-gray-500">No orders yet. Add products to your cart and tap Order Now.</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {orders.map((o) => {
            const trackable = ["confirmed", "assigned", "picked_up"].includes(o.status);
            return (
              <li key={o.id} className="py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-gray-900">{o.order_number}</p>
                  <p className="text-[11px] text-gray-500">
                    {new Date(o.created_at).toLocaleDateString()} · {formatUGX(o.total_ugx)} · {ORDER_STATUS_LABELS[o.status]}
                  </p>
                </div>
                {o.status === "awaiting_payment" ? (
                  <Link href="/chat" className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#075E54] text-white text-xs font-bold">
                    <MessageCircle size={13} /> Pay
                  </Link>
                ) : trackable ? (
                  <Link href={`/track?order=${o.id}`} className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold">
                    <MapPin size={13} /> Track
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const PAYMENT_OPTIONS: { id: PaymentMethod; label: string; hint: string; needsPhone: boolean }[] = [
  { id: "mtn_momo", label: "MTN Mobile Money", hint: "Pay from your MTN MoMo wallet", needsPhone: true },
  { id: "airtel_money", label: "Airtel Money", hint: "Pay from your Airtel Money wallet", needsPhone: true },
  { id: "card", label: "Visa / Mastercard", hint: "Card details are entered securely at checkout", needsPhone: false },
  { id: "cash_on_delivery", label: "Cash on Delivery", hint: "Pay the rider when your order arrives", needsPhone: false },
];

/** Account page for signed-in shoppers: payment method + about */
export const AccountView: React.FC = () => {
  const { user, updateProfile, logout, deleteAccount } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod | "">(user?.payment_method || "");
  const [payPhone, setPayPhone] = useState(user?.payment_phone || user?.phone || "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMethod(user?.payment_method || "");
    setPayPhone(user?.payment_phone || user?.phone || "");
  }, [user?.payment_method, user?.payment_phone, user?.phone]);

  if (!user) return null;
  const selected = PAYMENT_OPTIONS.find((o) => o.id === method);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!method) return setError("Choose a payment method.");
    if (selected?.needsPhone && !/^\+?\d[\d\s]{8,14}$/.test(payPhone.trim())) {
      return setError("Enter the mobile-money number, e.g. +256 772 123456.");
    }
    setError(null);
    setSaving(true);
    const res = await updateProfile({
      payment_method: method,
      payment_phone: selected?.needsPhone ? payPhone.trim() : undefined,
    });
    setSaving(false);
    if (res.error) return setError(res.error);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Signed-in user */}
      <div className="flex items-center gap-3 pb-4 border-b border-gray-200">
        <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center font-black text-lg">
          {user.full_name ? user.full_name[0].toUpperCase() : <User size={20} />}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-black text-gray-900 truncate">Account</h1>
          <p className="text-xs text-gray-500 truncate">
            {user.full_name} · {user.email}
          </p>
        </div>
      </div>

      <MyOrders />

      {/* Payment method */}
      <form onSubmit={handleSave} className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
        <h2 className="text-base font-black text-gray-900 mb-1 flex items-center gap-2">
          <CreditCard size={18} className="text-emerald-700" />
          Payment Method
        </h2>
        <p className="text-xs text-gray-500 mb-4">Your preferred way to pay. You can still change it at checkout.</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {PAYMENT_OPTIONS.map((opt) => {
            const active = method === opt.id;
            const Icon = opt.needsPhone ? Smartphone : opt.id === "card" ? CreditCard : Banknote;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMethod(opt.id)}
                className={`text-left p-3 rounded-xl border flex items-start gap-2.5 transition ${
                  active ? "border-emerald-700 bg-emerald-50" : "border-gray-200 hover:bg-gray-50"
                }`}
              >
                <Icon size={18} className={active ? "text-emerald-700 mt-0.5" : "text-gray-400 mt-0.5"} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-gray-900">{opt.label}</span>
                  <span className="block text-[11px] text-gray-500">{opt.hint}</span>
                </span>
                {active && <Check size={16} className="text-emerald-700 shrink-0" />}
              </button>
            );
          })}
        </div>

        {selected?.needsPhone && (
          <label className="block text-xs mt-4">
            <span className="block font-medium text-gray-700 mb-1">{selected.label} number</span>
            <input
              type="tel"
              value={payPhone}
              onChange={(e) => setPayPhone(e.target.value)}
              placeholder="+256 7XX XXX XXX"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:border-emerald-700"
            />
          </label>
        )}

        {error && <p className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="mt-4 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black rounded-lg flex items-center gap-1.5"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : null}
          {saved ? "Saved" : "Save payment method"}
        </button>
      </form>

      {/* About */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 sm:p-6 shadow-2xs">
        <h2 className="text-base font-black text-gray-900 mb-2 flex items-center gap-2">
          <Info size={18} className="text-emerald-700" />
          About
        </h2>
        <p className="text-xs text-gray-600 leading-relaxed">
          ShopUg — Made In Uganda is a marketplace for authentic Ugandan products, sold directly by local farmers,
          artisans and manufacturers. Pay with MTN Mobile Money, Airtel Money, card or cash on delivery, and get
          delivery anywhere in Uganda.
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-y-2 text-xs">
          <dt className="text-gray-500">App version</dt>
          <dd className="text-gray-900 font-semibold text-right">1.0.0</dd>
          <dt className="text-gray-500">Member since</dt>
          <dd className="text-gray-900 font-semibold text-right">
            {new Date(user.created_at).toLocaleDateString("en-UG", { year: "numeric", month: "long" })}
          </dd>
        </dl>
        <Link href="/privacy" className="mt-3 inline-block text-xs font-bold text-emerald-700 underline">
          Privacy Policy
        </Link>
      </div>

      <button
        onClick={() => logout()}
        className="w-full py-3 border border-red-200 text-red-600 hover:bg-red-50 rounded-xl text-sm font-bold flex items-center justify-center gap-2"
      >
        <LogOut size={16} /> Sign Out
      </button>

      {/* Permanent account deletion (required by the App Store and Google Play) */}
      {!confirmDelete ? (
        <button
          onClick={() => setConfirmDelete(true)}
          className="w-full py-2.5 text-xs font-bold text-gray-500 hover:text-red-600 flex items-center justify-center gap-1.5"
        >
          <Trash2 size={14} /> Delete my account
        </button>
      ) : (
        <div className="border border-red-200 bg-red-50 rounded-xl p-4 text-xs text-red-900">
          <p className="font-black text-sm mb-1">Delete your ShopUg account?</p>
          <p className="mb-3">
            This permanently removes your profile, chats, saved details and order history. It can&apos;t be undone.
          </p>
          {deleteError && <p className="mb-2 font-semibold text-red-700">{deleteError}</p>}
          <div className="flex gap-2">
            <button
              onClick={() => {
                setConfirmDelete(false);
                setDeleteError(null);
              }}
              disabled={deleting}
              className="flex-1 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 font-bold"
            >
              Keep account
            </button>
            <button
              onClick={async () => {
                setDeleting(true);
                setDeleteError(null);
                const res = await deleteAccount();
                setDeleting(false);
                if (res.error) setDeleteError(res.error);
              }}
              disabled={deleting}
              className="flex-1 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white font-black flex items-center justify-center gap-1.5"
            >
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete forever
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
