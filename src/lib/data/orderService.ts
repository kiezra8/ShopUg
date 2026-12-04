// ShopUg — Orders, payment settings and boda riders (Supabase)
// Orders are placed through the database function place_order(), which calculates prices
// from the products table and posts the automatic payment-instructions reply in the chat.

import { createClient } from "@/lib/supabase/client";
import { CartItem } from "@/types/marketplace";

export type OrderStatus = "awaiting_payment" | "confirmed" | "assigned" | "picked_up" | "delivered" | "cancelled";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed (paid)",
  assigned: "Rider assigned",
  picked_up: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export interface OrderLine {
  product_id: string;
  name: string;
  quantity: number;
  purchase_type: "retail" | "wholesale";
  unit_price_ugx: number;
  total_price_ugx: number;
  variant?: Record<string, string> | null;
}

export interface DbOrder {
  id: string;
  order_number: string;
  customer_id: string;
  items: OrderLine[];
  subtotal_ugx: number;
  discount_ugx: number;
  coupon_code: string | null;
  delivery_fee_ugx: number;
  total_ugx: number;
  status: OrderStatus;
  payment_reference: string | null;
  paid_at: string | null;
  rider_id: string | null;
  delivery_lat: number | null;
  delivery_lng: number | null;
  delivery_note: string | null;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentSettings {
  mtn_merchant_code: string;
  mtn_merchant_name: string;
  airtel_merchant_code: string;
  airtel_merchant_name: string;
  bank_name: string;
  bank_account_name: string;
  bank_account_number: string;
  extra_note: string;
}

export interface RiderProfile {
  id: string;
  full_name: string;
  phone: string;
  email: string;
}

export interface RiderLocation {
  rider_id: string;
  lat: number;
  lng: number;
  heading: number | null;
  speed: number | null;
  accuracy: number | null;
  is_sharing: boolean;
  updated_at: string;
}

function friendly(e: unknown): Error {
  const msg = e instanceof Error ? e.message : String((e as { message?: string })?.message || e);
  if (/does not exist|schema cache|Could not find the function/i.test(msg)) {
    return new Error("Orders aren't set up in the database yet — run the latest Supabase SQL file.");
  }
  if (/sign in/i.test(msg)) return new Error("Please sign in to place your order.");
  return new Error(msg);
}

/** Try to get the customer's location for delivery (never blocks the order for long) */
export function getDeliveryLocation(timeoutMs = 6000): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 60000 }
    );
  });
}

// ───────────── Customers ─────────────

export async function placeOrder(
  cart: CartItem[],
  location: { lat: number; lng: number } | null,
  coupon: string | null = null
): Promise<DbOrder> {
  const items = cart.map((c) => ({
    product_id: c.product_id,
    quantity: c.quantity,
    purchase_type: c.purchase_type || "retail",
    variant: c.selected_variant || null,
  }));
  const { data, error } = await createClient().rpc("place_order", {
    p_items: items,
    p_delivery_lat: location?.lat ?? null,
    p_delivery_lng: location?.lng ?? null,
    p_note: null,
    p_coupon: coupon,
  });
  if (error) throw friendly(error);
  return data as DbOrder;
}

export async function fetchMyOrders(): Promise<DbOrder[]> {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .eq("customer_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw friendly(error);
  return (data || []) as DbOrder[];
}

export async function fetchOrder(id: string): Promise<DbOrder | null> {
  const { data, error } = await createClient().from("orders").select("*").eq("id", id).maybeSingle();
  if (error) throw friendly(error);
  return (data as DbOrder) || null;
}

/** Live order changes. Pass an order id to follow one order, or null for all visible orders. */
export function subscribeToOrders(orderId: string | null, onChange: (o: DbOrder) => void): () => void {
  const supabase = createClient();
  const channel = supabase
    .channel(`orders-${orderId || "all"}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "orders", ...(orderId ? { filter: `id=eq.${orderId}` } : {}) },
      (payload) => {
        if (payload.new && (payload.new as DbOrder).id) onChange(payload.new as DbOrder);
      }
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

// ───────────── Admin ─────────────

export async function fetchAllOrders(): Promise<DbOrder[]> {
  const { data, error } = await createClient().from("orders").select("*").order("created_at", { ascending: false }).limit(300);
  if (error) throw friendly(error);
  return (data || []) as DbOrder[];
}

export async function updateOrder(id: string, patch: Partial<DbOrder>): Promise<DbOrder> {
  const { data, error } = await createClient().from("orders").update(patch).eq("id", id).select("*").single();
  if (error) throw friendly(error);
  return data as DbOrder;
}

export async function fetchPaymentSettings(): Promise<PaymentSettings | null> {
  const { data, error } = await createClient().from("payment_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw friendly(error);
  return (data as PaymentSettings) || null;
}

export async function savePaymentSettings(settings: PaymentSettings): Promise<void> {
  const { error } = await createClient()
    .from("payment_settings")
    .update({ ...settings, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw friendly(error);
}

export async function fetchRiders(): Promise<RiderProfile[]> {
  const { data, error } = await createClient()
    .from("profiles")
    .select("id, full_name, phone, email")
    .eq("role", "rider")
    .order("full_name");
  if (error) throw friendly(error);
  return (data || []).map((r) => ({ id: r.id, full_name: r.full_name || "Rider", phone: r.phone || "", email: r.email || "" }));
}

export async function createRider(input: { login: string; password: string; fullName: string; phone: string }): Promise<void> {
  const { error } = await createClient().rpc("admin_create_rider", {
    p_login: input.login,
    p_password: input.password,
    p_full_name: input.fullName,
    p_phone: input.phone,
  });
  if (error) throw friendly(error);
}

export async function setRiderPassword(riderId: string, password: string): Promise<void> {
  const { error } = await createClient().rpc("admin_set_rider_password", { p_rider: riderId, p_password: password });
  if (error) throw friendly(error);
}

export async function setRiderEmail(riderId: string, email: string): Promise<void> {
  const { error } = await createClient().rpc("admin_set_rider_email", { p_rider: riderId, p_email: email });
  if (error) throw friendly(error);
}

export async function fetchRiderLocations(): Promise<RiderLocation[]> {
  const { data, error } = await createClient().from("rider_locations").select("*");
  if (error) throw friendly(error);
  return (data || []) as RiderLocation[];
}

// ───────────── Riders & tracking ─────────────

export async function fetchRiderLocation(riderId: string): Promise<RiderLocation | null> {
  const { data } = await createClient().from("rider_locations").select("*").eq("rider_id", riderId).maybeSingle();
  return (data as RiderLocation) || null;
}

export function subscribeToRiderLocation(riderId: string | null, onChange: (loc: RiderLocation) => void): () => void {
  const supabase = createClient();
  const channel = supabase
    .channel(`rider-loc-${riderId || "all"}-${Math.random().toString(36).slice(2)}`)
    .on(
      "postgres_changes",
      { event: "*", schema: "public", table: "rider_locations", ...(riderId ? { filter: `rider_id=eq.${riderId}` } : {}) },
      (payload) => {
        if (payload.new && (payload.new as RiderLocation).rider_id) onChange(payload.new as RiderLocation);
      }
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export async function shareRiderLocation(riderId: string, pos: GeolocationPosition, sharing = true): Promise<void> {
  await createClient().from("rider_locations").upsert({
    rider_id: riderId,
    lat: pos.coords.latitude,
    lng: pos.coords.longitude,
    heading: pos.coords.heading,
    speed: pos.coords.speed,
    accuracy: pos.coords.accuracy,
    is_sharing: sharing,
    updated_at: new Date().toISOString(),
  });
}

export async function stopSharingLocation(riderId: string): Promise<void> {
  await createClient().from("rider_locations").update({ is_sharing: false }).eq("rider_id", riderId);
}

export async function fetchRiderOrders(riderId: string): Promise<DbOrder[]> {
  const { data, error } = await createClient()
    .from("orders")
    .select("*")
    .eq("rider_id", riderId)
    .in("status", ["assigned", "picked_up", "delivered"])
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw friendly(error);
  return (data || []) as DbOrder[];
}

export async function riderUpdateOrder(orderId: string, status: "picked_up" | "delivered"): Promise<void> {
  const { error } = await createClient().rpc("rider_update_order", { p_order_id: orderId, p_status: status });
  if (error) throw friendly(error);
}

/** Customer shares where they are right now, so the rider can find them */
export async function shareCustomerLocation(orderId: string, lat: number, lng: number): Promise<void> {
  const { error } = await createClient().rpc("customer_share_location", { p_order_id: orderId, p_lat: lat, p_lng: lng });
  if (error) throw friendly(error);
}

/** Basic contact details (customers see their rider; riders see their customers) */
export async function fetchContact(userId: string): Promise<{ full_name: string; phone: string } | null> {
  const { data } = await createClient().from("profiles").select("full_name, phone").eq("id", userId).maybeSingle();
  return data ? { full_name: data.full_name || "", phone: data.phone || "" } : null;
}

/** Google Maps directions link (no API key needed) */
export function directionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
}
