-- ============================================================================
-- UG Made — Let the website (Supabase Data API) reach the tables
-- Newer Supabase projects don't grant table access to the `anon` / `authenticated`
-- roles automatically, which makes every request fail with
-- "permission denied for table ...". Row Level Security (set up in the earlier
-- migrations) still decides WHICH rows each user may read or change:
--   shoppers read active products / slides / pictures, users see their own profile
--   and chat, and only the admin can create, edit or delete.
-- Safe to re-run.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- Public catalogue & site content: readable by everyone (RLS limits to active rows)
GRANT SELECT ON public.products, public.product_images, public.product_variants,
               public.hero_slides, public.site_images
  TO anon;

-- Signed-in users (customers and the admin): RLS decides what each can do
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.profiles,
  public.messages,
  public.products,
  public.product_images,
  public.product_variants,
  public.hero_slides,
  public.site_images
  TO authenticated;

-- Helper used by the security rules
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
