-- ============================================================================
-- UG Made — Orders via chat, automatic payment replies, boda riders with live GPS,
--           customer preferences (cookies) for recommendations.
-- Run in Supabase → SQL Editor after the earlier migrations. Safe to re-run.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. ROLES: customer, admin, rider (boda riders)
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('customer', 'admin', 'rider'));

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cookie_consent BOOLEAN;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;

CREATE OR REPLACE FUNCTION public.is_rider()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'rider');
$$;

CREATE OR REPLACE FUNCTION public.admin_user_id()
RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM public.profiles WHERE role = 'admin' ORDER BY created_at LIMIT 1;
$$;

-- ---------------------------------------------------------------------------
-- 1. PAYMENT SETTINGS (merchant codes the automatic reply tells customers to pay to)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  mtn_merchant_code TEXT NOT NULL DEFAULT '',
  mtn_merchant_name TEXT NOT NULL DEFAULT 'UG Made',
  airtel_merchant_code TEXT NOT NULL DEFAULT '',
  airtel_merchant_name TEXT NOT NULL DEFAULT 'UG Made',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account_name TEXT NOT NULL DEFAULT '',
  bank_account_number TEXT NOT NULL DEFAULT '',
  extra_note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.payment_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.payment_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "payment_settings_read" ON public.payment_settings;
CREATE POLICY "payment_settings_read" ON public.payment_settings FOR SELECT USING (TRUE);
DROP POLICY IF EXISTS "payment_settings_admin" ON public.payment_settings;
CREATE POLICY "payment_settings_admin" ON public.payment_settings
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. ORDERS
-- ---------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.order_number_seq;

CREATE TABLE IF NOT EXISTS public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT NOT NULL UNIQUE,
  customer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  items JSONB NOT NULL,                        -- [{product_id, name, quantity, purchase_type, unit_price_ugx, total_price_ugx, variant}]
  subtotal_ugx INTEGER NOT NULL,
  discount_ugx INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  delivery_fee_ugx INTEGER NOT NULL DEFAULT 0,
  total_ugx INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment', 'confirmed', 'assigned', 'picked_up', 'delivered', 'cancelled')),
  payment_reference TEXT,                      -- TID / bank reference sent by the customer
  paid_at TIMESTAMPTZ,
  rider_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  delivery_lat DOUBLE PRECISION,
  delivery_lng DOUBLE PRECISION,
  delivery_note TEXT,
  admin_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS discount_ugx INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
CREATE INDEX IF NOT EXISTS orders_customer_idx ON public.orders (customer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS orders_rider_idx ON public.orders (rider_id, status);

DROP TRIGGER IF EXISTS orders_touch ON public.orders;
CREATE TRIGGER orders_touch BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "orders_read" ON public.orders;
CREATE POLICY "orders_read" ON public.orders
  FOR SELECT USING (customer_id = auth.uid() OR rider_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "orders_admin_update" ON public.orders;
CREATE POLICY "orders_admin_update" ON public.orders
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "orders_admin_delete" ON public.orders;
CREATE POLICY "orders_admin_delete" ON public.orders FOR DELETE USING (public.is_admin());
-- Customers create orders only through place_order() below (prices are calculated in the database)

-- Messages can belong to an order, be marked as automatic, and reply to another message
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS is_auto BOOLEAN NOT NULL DEFAULT FALSE;

-- Build the automatic payment-instructions message from payment_settings
CREATE OR REPLACE FUNCTION public.payment_instructions(p_order public.orders)
RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  s public.payment_settings;
  lines TEXT := '';
BEGIN
  SELECT * INTO s FROM public.payment_settings WHERE id = 1;
  IF s.mtn_merchant_code <> '' THEN
    lines := lines || E'\n• MTN MoMo — Merchant Code: ' || s.mtn_merchant_code || ' (' || s.mtn_merchant_name || ')';
  END IF;
  IF s.airtel_merchant_code <> '' THEN
    lines := lines || E'\n• Airtel Money — Merchant Code: ' || s.airtel_merchant_code || ' (' || s.airtel_merchant_name || ')';
  END IF;
  IF s.bank_account_number <> '' THEN
    lines := lines || E'\n• Bank — ' || s.bank_name || ', ' || s.bank_account_name || ', Account: ' || s.bank_account_number;
  END IF;
  IF lines = '' THEN
    lines := E'\n• Our team will send you the payment details here shortly.';
  END IF;

  RETURN '✅ Order ' || p_order.order_number || ' received — Total: UGX ' || to_char(p_order.total_ugx, 'FM999,999,999') || '.'
    || E'\n\nTo confirm your order, please pay using any of these options:' || lines
    || E'\n\nAfter paying, reply here with your Transaction ID (TID) or bank reference. Your order is confirmed as soon as we receive it.'
    || CASE WHEN s.extra_note <> '' THEN E'\n\n' || s.extra_note ELSE '' END;
END;
$$;

-- Place an order from the cart: prices come from the products table, not the browser
DROP FUNCTION IF EXISTS public.place_order(JSONB, DOUBLE PRECISION, DOUBLE PRECISION, TEXT);
CREATE OR REPLACE FUNCTION public.place_order(
  p_items JSONB,                  -- [{product_id, quantity, purchase_type, variant}]
  p_delivery_lat DOUBLE PRECISION DEFAULT NULL,
  p_delivery_lng DOUBLE PRECISION DEFAULT NULL,
  p_note TEXT DEFAULT NULL,
  p_coupon TEXT DEFAULT NULL
)
RETURNS public.orders LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_item JSONB;
  v_prod public.products;
  v_qty INTEGER;
  v_type TEXT;
  v_unit INTEGER;
  v_min INTEGER;
  v_lines JSONB := '[]'::jsonb;
  v_subtotal INTEGER := 0;
  v_discount INTEGER := 0;
  v_coupon TEXT := upper(trim(COALESCE(p_coupon, '')));
  v_order public.orders;
  v_summary TEXT := '';
  v_admin UUID := public.admin_user_id();
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Please sign in to place an order'; END IF;
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN RAISE EXCEPTION 'Your cart is empty'; END IF;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_prod FROM public.products WHERE id = v_item->>'product_id' AND status = 'active';
    IF NOT FOUND THEN CONTINUE; END IF;
    v_qty := GREATEST(1, COALESCE((v_item->>'quantity')::INTEGER, 1));
    v_type := COALESCE(v_item->>'purchase_type', 'retail');
    v_min := COALESCE(v_prod.wholesale_min_qty, 10);
    IF v_type = 'wholesale' AND v_qty >= v_min THEN
      v_unit := COALESCE(v_prod.wholesale_price_ugx, (ROUND(v_prod.price_ugx * 0.85 / 100.0) * 100)::INTEGER);
    ELSE
      v_type := 'retail';
      v_unit := v_prod.price_ugx;
    END IF;
    v_subtotal := v_subtotal + v_unit * v_qty;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_prod.id, 'name', v_prod.name, 'quantity', v_qty, 'purchase_type', v_type,
      'unit_price_ugx', v_unit, 'total_price_ugx', v_unit * v_qty, 'variant', v_item->'variant'
    );
    v_summary := v_summary || E'\n' || jsonb_array_length(v_lines) || '. ' || v_qty || '× ' || v_prod.name
      || ' (' || initcap(v_type) || ') — UGX ' || to_char(v_unit * v_qty, 'FM999,999,999');
  END LOOP;

  IF jsonb_array_length(v_lines) = 0 THEN RAISE EXCEPTION 'None of the items in your cart are available'; END IF;

  -- Same coupons as the cart
  IF v_coupon = 'MIU2026' THEN
    v_discount := ROUND(v_subtotal * 0.10)::INTEGER;
  ELSIF v_coupon = 'UGANDA50' AND v_subtotal >= 150000 THEN
    v_discount := 20000;
  ELSE
    v_coupon := NULL;
  END IF;

  INSERT INTO public.orders (order_number, customer_id, items, subtotal_ugx, discount_ugx, coupon_code, total_ugx, delivery_lat, delivery_lng, delivery_note)
  VALUES (
    'UGM-' || to_char(NOW(), 'YYMMDD') || '-' || lpad(nextval('public.order_number_seq')::TEXT, 4, '0'),
    v_uid, v_lines, v_subtotal, v_discount, v_coupon, v_subtotal - v_discount, p_delivery_lat, p_delivery_lng, NULLIF(trim(p_note), '')
  )
  RETURNING * INTO v_order;

  -- The customer's order message …
  INSERT INTO public.messages (conversation_user_id, sender_id, sender_role, body, is_order, order_id)
  VALUES (v_uid, v_uid, 'customer',
    '🛒 NEW ORDER ' || v_order.order_number || v_summary
      || CASE WHEN v_discount > 0 THEN E'\nDiscount (' || v_coupon || '): -UGX ' || to_char(v_discount, 'FM999,999,999') ELSE '' END
      || E'\n\nTotal: UGX ' || to_char(v_order.total_ugx, 'FM999,999,999'),
    TRUE, v_order.id);

  -- … and the automatic reply with payment instructions
  IF v_admin IS NOT NULL THEN
    INSERT INTO public.messages (conversation_user_id, sender_id, sender_role, body, order_id, is_auto)
    VALUES (v_uid, v_admin, 'admin', public.payment_instructions(v_order), v_order.id, TRUE);
  END IF;

  RETURN v_order;
END;
$$;

-- When a customer sends a TID / bank reference while an order awaits payment → confirm that order
CREATE OR REPLACE FUNCTION public.detect_payment_reference()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_order public.orders;
  v_ref TEXT;
  v_admin UUID := public.admin_user_id();
BEGIN
  IF NEW.sender_role <> 'customer' OR NEW.is_order OR NEW.body IS NULL THEN RETURN NEW; END IF;

  SELECT * INTO v_order FROM public.orders
  WHERE customer_id = NEW.conversation_user_id AND status = 'awaiting_payment'
  ORDER BY created_at DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;   -- only applies to orders, not random texts

  -- "TID: 12345678901", "Txn ID MP231123.1234.A12345", "Ref ABC12345", or a long transaction number
  v_ref := substring(NEW.body FROM '(?i)(?:tid|txn|trans(?:action)?\s*id|transaction|ref(?:erence)?|receipt)\s*(?:no\.?|number|id)?\s*[:#.-]?\s*([A-Za-z0-9][A-Za-z0-9.-]{5,})');
  IF v_ref IS NULL THEN
    -- a standalone number of 8+ digits that isn't a Ugandan phone number
    v_ref := substring(NEW.body FROM '\m([0-9]{8,})\M');
    IF v_ref ~ '^(0|256)?7[0-9]{8}$' THEN v_ref := NULL; END IF;
  END IF;
  v_ref := rtrim(v_ref, '.-');   -- "…Id: 31234567890." → "31234567890"
  -- A real payment reference always contains digits ("transaction failed" is not a TID)
  IF v_ref IS NULL OR v_ref !~ '[0-9]' THEN RETURN NEW; END IF;

  UPDATE public.orders SET status = 'confirmed', payment_reference = v_ref, paid_at = NOW()
  WHERE id = v_order.id;

  IF v_admin IS NOT NULL THEN
    INSERT INTO public.messages (conversation_user_id, sender_id, sender_role, body, order_id, is_auto, reply_to_id)
    VALUES (NEW.conversation_user_id, v_admin, 'admin',
      '🎉 Thank you! Payment reference ' || v_ref || ' received — your order ' || v_order.order_number || ' is confirmed.'
        || E'\nWe''ll assign a boda rider and you can follow your delivery live here: /track?order=' || v_order.id,
      v_order.id, TRUE, NEW.id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS messages_detect_payment ON public.messages;
CREATE TRIGGER messages_detect_payment AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.detect_payment_reference();

-- Tell the customer in chat when a rider is assigned / the order is delivered
CREATE OR REPLACE FUNCTION public.order_status_messages()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_admin UUID := public.admin_user_id();
  v_rider public.profiles;
  v_body TEXT;
BEGIN
  IF v_admin IS NULL THEN RETURN NEW; END IF;

  IF NEW.rider_id IS NOT NULL AND NEW.rider_id IS DISTINCT FROM OLD.rider_id THEN
    SELECT * INTO v_rider FROM public.profiles WHERE id = NEW.rider_id;
    v_body := '🏍️ Your order ' || NEW.order_number || ' has been assigned to ' || COALESCE(v_rider.full_name, 'our boda rider')
      || CASE WHEN COALESCE(v_rider.phone, '') <> '' THEN ' (' || v_rider.phone || ')' ELSE '' END
      || E'.\nFollow your delivery live: /track?order=' || NEW.id;
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'picked_up' THEN
    v_body := '📦 Your order ' || NEW.order_number || E' has been picked up and is on the way.\nTrack it live: /track?order=' || NEW.id;
  ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'delivered' THEN
    v_body := '✅ Your order ' || NEW.order_number || ' has been delivered. Thank you for buying Ugandan! 🇺🇬';
  END IF;

  IF v_body IS NOT NULL THEN
    INSERT INTO public.messages (conversation_user_id, sender_id, sender_role, body, order_id, is_auto)
    VALUES (NEW.customer_id, v_admin, 'admin', v_body, NEW.id, TRUE);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_status_messages ON public.orders;
CREATE TRIGGER orders_status_messages AFTER UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.order_status_messages();

-- Assigning a rider moves the order to "assigned"
CREATE OR REPLACE FUNCTION public.orders_on_assign()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.rider_id IS NOT NULL AND NEW.rider_id IS DISTINCT FROM OLD.rider_id AND NEW.status IN ('awaiting_payment', 'confirmed') THEN
    NEW.status := 'assigned';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS orders_assign ON public.orders;
CREATE TRIGGER orders_assign BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_on_assign();

-- Riders may only move their own orders along (picked up → delivered)
CREATE OR REPLACE FUNCTION public.rider_update_order(p_order_id UUID, p_status TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_rider() THEN RAISE EXCEPTION 'Riders only'; END IF;
  IF p_status NOT IN ('picked_up', 'delivered') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  UPDATE public.orders SET status = p_status WHERE id = p_order_id AND rider_id = auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not assigned to you'; END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. RIDERS — admin creates their login; riders share live GPS
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

CREATE OR REPLACE FUNCTION public.admin_create_rider(p_login TEXT, p_password TEXT, p_full_name TEXT, p_phone TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE
  v_email TEXT := lower(trim(p_login));
  v_id UUID := gen_random_uuid();
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  IF position('@' IN v_email) = 0 THEN v_email := v_email || '@riders.ugmade.app'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) THEN RAISE EXCEPTION 'That login is already taken'; END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object('full_name', p_full_name, 'phone', p_phone),
    NOW(), NOW(), '', '', '', ''
  );
  INSERT INTO auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
          'email', v_id::text, NOW(), NOW(), NOW());

  -- handle_new_user() created the profile; make it a rider
  UPDATE public.profiles SET role = 'rider', full_name = p_full_name, phone = p_phone WHERE id = v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_rider_password(p_rider UUID, p_password TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_rider AND role = 'rider') THEN RAISE EXCEPTION 'Not a rider'; END IF;
  IF length(p_password) < 6 THEN RAISE EXCEPTION 'Password must be at least 6 characters'; END IF;
  UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = NOW()
  WHERE id = p_rider;
END;
$$;

CREATE TABLE IF NOT EXISTS public.rider_locations (
  rider_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  heading DOUBLE PRECISION,
  speed DOUBLE PRECISION,
  accuracy DOUBLE PRECISION,
  is_sharing BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.rider_locations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "rider_locations_read" ON public.rider_locations;
CREATE POLICY "rider_locations_read" ON public.rider_locations FOR SELECT USING (
  rider_id = auth.uid() OR public.is_admin() OR EXISTS (
    SELECT 1 FROM public.orders o
    WHERE o.rider_id = rider_locations.rider_id AND o.customer_id = auth.uid()
      AND o.status IN ('assigned', 'picked_up')
  )
);
DROP POLICY IF EXISTS "rider_locations_write" ON public.rider_locations;
CREATE POLICY "rider_locations_write" ON public.rider_locations
  FOR ALL USING (rider_id = auth.uid() AND public.is_rider()) WITH CHECK (rider_id = auth.uid() AND public.is_rider());

-- Customers may see the name & phone of the rider delivering their order
DROP POLICY IF EXISTS "profiles_select_assigned_rider" ON public.profiles;
CREATE POLICY "profiles_select_assigned_rider" ON public.profiles FOR SELECT USING (
  role = 'rider' AND EXISTS (SELECT 1 FROM public.orders o WHERE o.rider_id = profiles.id AND o.customer_id = auth.uid())
);
-- Riders may see the name & phone of customers whose orders they deliver
DROP POLICY IF EXISTS "profiles_select_my_customers" ON public.profiles;
CREATE POLICY "profiles_select_my_customers" ON public.profiles FOR SELECT USING (
  EXISTS (SELECT 1 FROM public.orders o WHERE o.customer_id = profiles.id AND o.rider_id = auth.uid())
);

-- ---------------------------------------------------------------------------
-- 4. CUSTOMER PREFERENCES (only collected after the customer accepts cookies)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_events (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('product_view', 'category_view', 'search', 'cart_add', 'order')),
  product_id TEXT,
  category_id TEXT,
  query TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS user_events_user_idx ON public.user_events (user_id, created_at DESC);

ALTER TABLE public.user_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "user_events_insert_own" ON public.user_events;
CREATE POLICY "user_events_insert_own" ON public.user_events FOR INSERT WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "user_events_read" ON public.user_events;
CREATE POLICY "user_events_read" ON public.user_events FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. ACCESS FOR THE WEBSITE + LIVE UPDATES
-- ---------------------------------------------------------------------------
GRANT SELECT ON public.payment_settings TO anon, authenticated;
GRANT UPDATE ON public.payment_settings TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.orders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rider_locations TO authenticated;
GRANT SELECT, INSERT ON public.user_events TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.user_events_id_seq TO authenticated;
GRANT EXECUTE ON FUNCTION public.place_order(JSONB, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rider_update_order(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_create_rider(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_rider_password(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_rider() TO anon, authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.rider_locations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
