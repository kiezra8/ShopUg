"use client";

// UG Made — Admin: merchant codes & bank details used in the automatic order reply.

import React, { useEffect, useState } from "react";
import { Loader2, Save, Check } from "lucide-react";
import { PaymentSettings, fetchPaymentSettings, savePaymentSettings } from "@/lib/data/orderService";

const EMPTY: PaymentSettings = {
  mtn_merchant_code: "",
  mtn_merchant_name: "UG Made",
  airtel_merchant_code: "",
  airtel_merchant_name: "UG Made",
  bank_name: "",
  bank_account_name: "",
  bank_account_number: "",
  extra_note: "",
};

const input = "w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:border-emerald-700 bg-white";
const label = "block text-[11px] font-bold text-gray-700 mb-1";

export function PaymentSettingsManager() {
  const [s, setS] = useState<PaymentSettings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchPaymentSettings()
      .then((data) => data && setS({ ...EMPTY, ...data }))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await savePaymentSettings(s);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof PaymentSettings) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setS({ ...s, [k]: e.target.value });

  // Preview of the automatic reply customers receive after ordering
  const options = [
    s.mtn_merchant_code && `• MTN MoMo — Merchant Code: ${s.mtn_merchant_code} (${s.mtn_merchant_name})`,
    s.airtel_merchant_code && `• Airtel Money — Merchant Code: ${s.airtel_merchant_code} (${s.airtel_merchant_name})`,
    s.bank_account_number && `• Bank — ${s.bank_name}, ${s.bank_account_name}, Account: ${s.bank_account_number}`,
  ].filter(Boolean);
  const preview = `✅ Order UGM-251123-0001 received — Total: UGX 85,000.\n\nTo confirm your order, please pay using any of these options:\n${
    options.length ? options.join("\n") : "• Our team will send you the payment details here shortly."
  }\n\nAfter paying, reply here with your Transaction ID (TID) or bank reference. Your order is confirmed as soon as we receive it.${
    s.extra_note ? `\n\n${s.extra_note}` : ""
  }`;

  if (loading) {
    return (
      <div className="flex justify-center py-10 text-gray-400">
        <Loader2 size={20} className="animate-spin" />
      </div>
    );
  }

  return (
    <form onSubmit={save} className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs space-y-4">
      <div>
        <h2 className="text-base font-black text-gray-900">Payment details</h2>
        <p className="text-[11px] text-gray-500">
          These appear in the automatic reply every customer gets right after ordering. When the customer replies with their TID or bank
          reference, the order is confirmed automatically.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label>
          <span className={label}>MTN MoMo merchant code</span>
          <input className={input} value={s.mtn_merchant_code} onChange={set("mtn_merchant_code")} placeholder="e.g. 123456" />
        </label>
        <label>
          <span className={label}>MTN merchant name</span>
          <input className={input} value={s.mtn_merchant_name} onChange={set("mtn_merchant_name")} />
        </label>
        <label>
          <span className={label}>Airtel Money merchant code</span>
          <input className={input} value={s.airtel_merchant_code} onChange={set("airtel_merchant_code")} placeholder="e.g. 654321" />
        </label>
        <label>
          <span className={label}>Airtel merchant name</span>
          <input className={input} value={s.airtel_merchant_name} onChange={set("airtel_merchant_name")} />
        </label>
        <label>
          <span className={label}>Bank name</span>
          <input className={input} value={s.bank_name} onChange={set("bank_name")} placeholder="e.g. Stanbic Bank" />
        </label>
        <label>
          <span className={label}>Account name</span>
          <input className={input} value={s.bank_account_name} onChange={set("bank_account_name")} />
        </label>
        <label className="sm:col-span-2">
          <span className={label}>Account number</span>
          <input className={input} value={s.bank_account_number} onChange={set("bank_account_number")} />
        </label>
        <label className="sm:col-span-2">
          <span className={label}>Extra note (optional)</span>
          <textarea className={`${input} min-h-[70px]`} value={s.extra_note} onChange={set("extra_note")} placeholder="e.g. Delivery within Kampala takes 24 hours." />
        </label>
      </div>

      <div>
        <p className={label}>Preview of the automatic reply</p>
        <pre className="whitespace-pre-wrap text-xs bg-[#efeae2] rounded-xl p-3 text-gray-800 font-sans">{preview}</pre>
      </div>

      {error && <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
      <button type="submit" disabled={saving} className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-black rounded-lg flex items-center gap-1.5">
        {saving ? <Loader2 size={14} className="animate-spin" /> : saved ? <Check size={14} /> : <Save size={14} />}
        {saved ? "Saved" : "Save payment details"}
      </button>
    </form>
  );
}
