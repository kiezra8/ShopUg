-- ============================================================================
-- ShopUg — Let a signed-in person permanently delete their own account.
-- Required by the Apple App Store (guideline 5.1.1(v)) and Google Play (account deletion policy).
-- Profile, chats, orders, preferences and rider data are removed by the existing
-- ON DELETE CASCADE foreign keys on auth.users.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.delete_own_account()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in';
  END IF;

  -- Uploaded files (voice notes, photos) stay readable by the shop but no longer point at the user
  BEGIN
    UPDATE storage.objects SET owner = NULL WHERE owner = v_uid;
  EXCEPTION WHEN undefined_column OR insufficient_privilege THEN
    NULL;
  END;

  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_own_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_own_account() TO authenticated;
