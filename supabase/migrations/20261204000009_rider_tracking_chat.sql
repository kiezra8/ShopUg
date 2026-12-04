-- ============================================================================
-- ShopUg — Live delivery tracking both ways + rider logins by email.
--  • Customers can share their live location on an active order, so the rider sees where they are
--  • Admin can change a rider's login email (password reset already exists)
-- Chat with riders uses the existing messages table: each rider has one conversation with the admin.
-- Safe to re-run.
-- ============================================================================

-- Customer shares their current location for an order that is on its way
CREATE OR REPLACE FUNCTION public.customer_share_location(p_order_id UUID, p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Please sign in'; END IF;
  IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
    RAISE EXCEPTION 'Invalid location';
  END IF;
  UPDATE public.orders SET delivery_lat = p_lat, delivery_lng = p_lng
  WHERE id = p_order_id AND customer_id = auth.uid()
    AND status IN ('awaiting_payment', 'confirmed', 'assigned', 'picked_up');
  IF NOT FOUND THEN RAISE EXCEPTION 'This order is not on its way'; END IF;
END;
$$;

-- Admin changes the email a rider signs in with
CREATE OR REPLACE FUNCTION public.admin_set_rider_email(p_rider UUID, p_email TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_email TEXT := lower(trim(p_email));
BEGIN
  IF NOT public.is_admin() THEN RAISE EXCEPTION 'Admins only'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_rider AND role = 'rider') THEN RAISE EXCEPTION 'Not a rider'; END IF;
  IF v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN RAISE EXCEPTION 'Enter a valid email address'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email AND id <> p_rider) THEN
    RAISE EXCEPTION 'That email is already used by another account';
  END IF;
  UPDATE auth.users SET email = v_email, email_confirmed_at = COALESCE(email_confirmed_at, NOW()), updated_at = NOW()
  WHERE id = p_rider;
  UPDATE auth.identities
  SET identity_data = identity_data || jsonb_build_object('email', v_email), updated_at = NOW()
  WHERE user_id = p_rider AND provider = 'email';
  UPDATE public.profiles SET email = v_email WHERE id = p_rider;
END;
$$;

REVOKE ALL ON FUNCTION public.customer_share_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_set_rider_email(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.customer_share_location(UUID, DOUBLE PRECISION, DOUBLE PRECISION) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_rider_email(UUID, TEXT) TO authenticated;
