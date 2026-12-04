-- UG Made — complete database setup (all migrations in order). Paste into Supabase → SQL Editor → Run.
-- Generated from supabase/migrations/*.sql — safe to re-run.

-- >>> supabase/migrations/20261122000001_auth_chat_storage.sql
-- ============================================================================
-- MIU — Accounts, admin role, support chat & storage
-- Run once in Supabase Dashboard → SQL Editor (safe to re-run).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. PROFILES (one per auth user)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer',
  payment_method TEXT,          -- mtn_momo | airtel_money | card | cash_on_delivery
  payment_phone TEXT,           -- mobile-money number for MoMo / Airtel
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS payment_phone TEXT;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- The one platform administrator
CREATE OR REPLACE FUNCTION public.admin_email()
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$ SELECT 'israelezrakisakye@gmail.com'::text $$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin');
$$;

-- Create a profile automatically on sign-up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone',
    CASE WHEN lower(NEW.email) = public.admin_email() THEN 'admin' ELSE 'customer' END
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Users may not change their own role (only the admin can)
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND NOT public.is_admin() THEN
    NEW.role := OLD.role;
  END IF;
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_protect_role ON public.profiles;
CREATE TRIGGER profiles_protect_role
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_own_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_own_or_admin" ON public.profiles
  FOR UPDATE USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own" ON public.profiles
  FOR INSERT WITH CHECK (id = auth.uid() AND role = 'customer');

-- Backfill profiles for users who signed up before this migration
INSERT INTO public.profiles (id, email, full_name, role)
SELECT u.id, u.email,
       COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
       CASE WHEN lower(u.email) = public.admin_email() THEN 'admin' ELSE 'customer' END
FROM auth.users u
ON CONFLICT (id) DO NOTHING;

-- Make sure the admin account is admin and can sign in without waiting for the confirmation email
UPDATE public.profiles SET role = 'admin' WHERE lower(email) = public.admin_email();
UPDATE auth.users SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
WHERE lower(email) = public.admin_email();

-- ---------------------------------------------------------------------------
-- 2. SUPPORT CHAT — every customer has one conversation with the admin
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'admin')),
  body TEXT,
  audio_path TEXT,              -- object path in the chat-media bucket
  audio_duration INT,
  is_order BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (body IS NOT NULL OR audio_path IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS messages_conversation_idx ON public.messages (conversation_user_id, created_at);

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "messages_select" ON public.messages;
CREATE POLICY "messages_select" ON public.messages
  FOR SELECT USING (conversation_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "messages_insert" ON public.messages;
CREATE POLICY "messages_insert" ON public.messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid() AND (
      (sender_role = 'customer' AND conversation_user_id = auth.uid())
      OR (sender_role = 'admin' AND public.is_admin())
    )
  );

DROP POLICY IF EXISTS "messages_update_read" ON public.messages;
CREATE POLICY "messages_update_read" ON public.messages
  FOR UPDATE USING (conversation_user_id = auth.uid() OR public.is_admin());

-- Live updates
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ---------------------------------------------------------------------------
-- 3. STORAGE
--   product-images : public photos sellers upload (5 angles per product)
--   chat-media     : private voice notes, stored under <conversation_user_id>/...
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('product-images', 'product-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('chat-media', 'chat-media', FALSE, 10485760)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "product_images_public_read" ON storage.objects;
CREATE POLICY "product_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "product_images_auth_upload" ON storage.objects;
CREATE POLICY "product_images_auth_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "chat_media_read" ON storage.objects;
CREATE POLICY "chat_media_read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'chat-media' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));

DROP POLICY IF EXISTS "chat_media_upload" ON storage.objects;
CREATE POLICY "chat_media_upload" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'chat-media' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin()));

-- >>> supabase/migrations/20261122000002_products_admin.sql
-- ============================================================================
-- MIU — Product catalogue managed by the admin (no sellers)
-- Run AFTER 20261122000001_auth_chat_storage.sql, in Supabase → SQL Editor.
-- Safe to re-run.
-- ============================================================================

-- No seller accounts any more: only customers and the admin
UPDATE public.profiles SET role = 'customer' WHERE role NOT IN ('customer', 'admin');
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('customer', 'admin'));

-- ---------------------------------------------------------------------------
-- PRODUCTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  manufacturer TEXT,                         -- business / company name only
  category_id TEXT,
  subcategory_id TEXT,
  category_name TEXT,
  subcategory_name TEXT,
  short_description TEXT NOT NULL DEFAULT '',
  full_description TEXT NOT NULL DEFAULT '',
  price_ugx INTEGER NOT NULL CHECK (price_ugx >= 0),
  compare_at_price_ugx INTEGER CHECK (compare_at_price_ugx IS NULL OR compare_at_price_ugx >= 0),
  discount_percentage INTEGER CHECK (discount_percentage IS NULL OR discount_percentage BETWEEN 0 AND 100),
  wholesale_price_ugx INTEGER CHECK (wholesale_price_ugx IS NULL OR wholesale_price_ugx >= 0),
  wholesale_min_qty INTEGER CHECK (wholesale_min_qty IS NULL OR wholesale_min_qty >= 1),
  inventory_quantity INTEGER NOT NULL DEFAULT 0 CHECK (inventory_quantity >= 0),
  sku TEXT,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_trending BOOLEAN NOT NULL DEFAULT FALSE,
  is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
  flash_sale_end TIMESTAMPTZ,
  verification_badge TEXT NOT NULL DEFAULT 'verified_made_in_uganda',
  production_location TEXT NOT NULL DEFAULT '',
  district TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'draft', 'rejected')),
  rating NUMERIC(2,1) NOT NULL DEFAULT 0,
  review_count INTEGER NOT NULL DEFAULT 0,
  sales_count INTEGER NOT NULL DEFAULT 0,
  specifications JSONB NOT NULL DEFAULT '{}'::jsonb,
  local_names JSONB NOT NULL DEFAULT '{}'::jsonb,   -- {"lg": ["engatto"], "sw": ["viatu"]}
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Older schema files may have created products with different columns — add any missing ones
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS manufacturer TEXT;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS wholesale_price_ugx INTEGER;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS wholesale_min_qty INTEGER;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS local_names JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS public.product_images (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL,
  storage_path TEXT,                          -- set when the file lives in the product-images bucket
  alt_text TEXT NOT NULL DEFAULT '',
  angle TEXT CHECK (angle IS NULL OR angle IN ('front', 'back', 'left', 'right', 'top', 'detail', 'in_use')),
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  product_id TEXT NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                         -- e.g. "Color", "Size"
  type TEXT NOT NULL DEFAULT 'material' CHECK (type IN ('color', 'size', 'material', 'pack_size')),
  value TEXT NOT NULL,
  price_adjustment_ugx INTEGER NOT NULL DEFAULT 0,
  inventory_quantity INTEGER NOT NULL DEFAULT 0,
  sku TEXT,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS product_images_product_idx ON public.product_images (product_id, position);
CREATE INDEX IF NOT EXISTS product_variants_product_idx ON public.product_variants (product_id, position);
CREATE INDEX IF NOT EXISTS products_category_idx ON public.products (category_id);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_touch ON public.products;
CREATE TRIGGER products_touch BEFORE UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- ROW LEVEL SECURITY — shoppers read active products, only the admin writes
-- ---------------------------------------------------------------------------
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active products" ON public.products;
DROP POLICY IF EXISTS "Sellers manage own products" ON public.products;
DROP POLICY IF EXISTS "products_read" ON public.products;
CREATE POLICY "products_read" ON public.products
  FOR SELECT USING (status = 'active' OR public.is_admin());

DROP POLICY IF EXISTS "products_admin_write" ON public.products;
CREATE POLICY "products_admin_write" ON public.products
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "product_images_read" ON public.product_images;
CREATE POLICY "product_images_read" ON public.product_images
  FOR SELECT USING (
    public.is_admin() OR EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'active')
  );

DROP POLICY IF EXISTS "product_images_admin_write" ON public.product_images;
CREATE POLICY "product_images_admin_write" ON public.product_images
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "product_variants_read" ON public.product_variants;
CREATE POLICY "product_variants_read" ON public.product_variants
  FOR SELECT USING (
    public.is_admin() OR EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.status = 'active')
  );

DROP POLICY IF EXISTS "product_variants_admin_write" ON public.product_variants;
CREATE POLICY "product_variants_admin_write" ON public.product_variants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- STORAGE — product photos: anyone can view, only the admin uploads/changes/deletes
-- ---------------------------------------------------------------------------
UPDATE storage.buckets SET public = TRUE, file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp']
WHERE id = 'product-images';

DROP POLICY IF EXISTS "product_images_auth_upload" ON storage.objects;
DROP POLICY IF EXISTS "product_images_admin_insert" ON storage.objects;
CREATE POLICY "product_images_admin_insert" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "product_images_admin_update" ON storage.objects;
CREATE POLICY "product_images_admin_update" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin());

DROP POLICY IF EXISTS "product_images_admin_delete" ON storage.objects;
CREATE POLICY "product_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'product-images' AND public.is_admin());

-- >>> supabase/migrations/20261122000003_seed_products.sql
-- ============================================================================
-- MIU — Seed the catalogue with the original 12 products (run after 20261122000002).
-- Existing rows are left untouched (ON CONFLICT DO NOTHING), so it is safe to re-run.
-- ============================================================================

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-1', 'mount-elgon-aa-reserve-arabica-coffee-500g', 'Mount Elgon AA Reserve Arabica Coffee (500g)', 'Mount Elgon Coffee Cooperative', 'cat-4', 'sub-4-1', 'Food & Beverages', 'Coffee', 'Single-origin volcanic altitude medium-dark roasted whole bean Arabica coffee.', 'Grown at 1,800m altitude on the fertile volcanic slopes of Mount Elgon in Eastern Uganda. Hand-picked by smallholder cooperative farmers, washed with fresh mountain stream water, and sun-dried on raised African beds. Cup profile notes of red currant, dark chocolate, and roasted hazelnut with a smooth honey finish. Certified 100% Ugandan produce.', 35000, 45000, 22, 48, 'ELGON-COF-500G', TRUE, TRUE, TRUE, NOW() + INTERVAL '60 hours', 'locally_grown', 'Mbale, Mount Elgon Slopes', 'Mbale', 'active', 4.9, 38, 312, '{"Origin":"Mount Elgon, Uganda","Altitude":"1,800 - 2,100 meters","Process":"Washed, Sun-dried","Roast Level":"Medium Dark","Weight":"500g","Certification":"Uganda Coffee Development Authority (UCDA)"}'::jsonb, '{"lg":["emmwanyi","kaawa"],"sw":["kahawa"],"nyn":["omwani"]}'::jsonb, '2024-01-15T09:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-1-1', 'prod-1', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg', 'Mount Elgon Coffee Beans', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-1-2', 'prod-1', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg', 'Freshly brewed cup', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-1-1', 'prod-1', 'Grind Type', 'material', 'Whole Beans', 0, 25, 'ELGON-WB', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-1-2', 'prod-1', 'Grind Type', 'material', 'Medium Grind (Filter/Drip)', 0, 15, 'ELGON-MG', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-1-3', 'prod-1', 'Grind Type', 'material', 'Fine Espresso', 0, 8, 'ELGON-FE', 2) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-2', 'handmade-ugandan-cowhide-leather-tote-bag', 'Handmade Ugandan Cowhide Leather Tote Bag', 'Nile Basin Leatherworks', 'cat-2', 'sub-2-1', 'Bags & Accessories', 'Handbags', 'Full-grain genuine Ugandan cowhide tote bag with brass hardware and interior phone pocket.', 'Artisanally crafted in Jinja from premium Ugandan vegetable-tanned cowhide. This timeless tote bag features double-reinforced handles, antique solid brass zips, and an interior kitenge-lined zippered pocket. Designed to age with a rich, unique patina over decades of daily use.', 185000, 230000, 20, 14, 'LEATH-TOTE-JN', TRUE, TRUE, FALSE, NULL, 'locally_manufactured', 'Jinja Industrial Area', 'Jinja', 'active', 4.8, 24, 87, '{"Material":"100% Genuine Ugandan Cowhide","Lining":"Ugandan Wax Kitenge Cotton","Dimensions":"38cm x 30cm x 12cm","Hardware":"Solid Antique Brass","Made In":"Jinja, Uganda"}'::jsonb, '{"lg":["ensawo","ensawo y''eddiba"],"sw":["mkoba","mkoba wa ngozi"],"nyn":["ensaho"]}'::jsonb, '2024-02-10T11:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-2-1', 'prod-2', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg', 'Leather Tote Front', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-2-2', 'prod-2', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg', 'Leather Tote Lifestyle', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-2-1', 'prod-2', 'Color', 'color', 'Saddle Tan', 0, 8, 'TOTE-TAN', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-2-2', 'prod-2', 'Color', 'color', 'Midnight Black', 0, 6, 'TOTE-BLK', 1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-3', 'royal-kampala-kitenge-wrap-maxi-dress', 'Royal Kampala Kitenge Wrap Maxi Dress', 'Afrocentric Threads Uganda', 'cat-1', 'sub-1-2', 'Fashion & Clothing', 'Women''s Clothing', 'Stunning vibrant African wax print wrap maxi dress with adjustable waist tie and flutter sleeves.', 'Expertly tailored in Kampala by master dressmakers at Afrocentric Threads. Features vibrant emerald and sun-gold geometric wax patterns. The versatile wrap silhouette flatters every body type and transitions effortlessly from daytime gatherings to celebratory events.', 95000, 125000, 24, 26, 'KIT-WRAP-MAXI', TRUE, TRUE, TRUE, NOW() + INTERVAL '60 hours', 'locally_manufactured', 'Lugogo, Kampala', 'Kampala', 'active', 4.7, 42, 165, '{"Fabric":"100% Pure Cotton Wax Kitenge","Care":"Cold Hand Wash or Gentle Machine Wash","Length":"Maxi (145cm)","Closure":"Side Tie Wrap","Tailored In":"Kampala, Uganda"}'::jsonb, '{"lg":["kitenge","ekiteeteeyi"],"sw":["kitenge","gauni"]}'::jsonb, '2024-02-14T14:30:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-3-1', 'prod-3', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg', 'Kitenge Wrap Dress', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-3-2', 'prod-3', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg', 'Kitenge Model Back View', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-3-1', 'prod-3', 'Size', 'size', 'S', 0, 6, 'WRAP-S', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-3-2', 'prod-3', 'Size', 'size', 'M', 0, 10, 'WRAP-M', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-3-3', 'prod-3', 'Size', 'size', 'L', 0, 7, 'WRAP-L', 2) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-3-4', 'prod-3', 'Size', 'size', 'XL', 0, 3, 'WRAP-XL', 3) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-4', 'raw-wild-rwenzori-forest-honey-1kg', 'Raw Wild Rwenzori Forest Honey (1kg)', 'Rwenzori Pure Apiaries', 'cat-4', 'sub-4-3', 'Food & Beverages', 'Honey', 'Unfiltered, unpasteurized 100% pure mountain forest bee honey from Kasese.', 'Harvested directly from traditional top-bar bee hives placed along the protected montane forests of the Rwenzori mountain range. This honey is cold-strained to preserve all natural pollens, enzymes, and antioxidants. Exhibits a deep amber tone with notes of eucalyptus and wild lavender.', 40000, 50000, 20, 35, 'RWEN-HONEY-1KG', TRUE, FALSE, FALSE, NULL, 'locally_grown', 'Kasese, Rwenzori Mountains', 'Kasese', 'active', 5, 51, 240, '{"Purity":"100% Raw Unpasteurized","Volume":"1,000 grams (1kg glass jar)","Origin":"Kasese District, Uganda","Harvest":"Sustainably forest harvested","Shelf Life":"Indefinite (store at room temp)"}'::jsonb, '{"lg":["omubisi gw''enjuki","omubisi"],"sw":["asali"],"nyn":["obwoki"],"ach":["mo kic"]}'::jsonb, '2024-01-20T10:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-4-1', 'prod-4', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg', 'Jar of Raw Honey', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-4-2', 'prod-4', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg', 'Honey with Dipper', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-5', 'pure-nilotica-shea-butter-cream-250g', 'Pure Nilotica Shea Butter Cream (250g)', 'Pearl Organics Skincare', 'cat-5', 'sub-5-1', 'Beauty & Personal Care', 'Skincare', 'Rare Ugandan Nilotica shea butter, ultra-soft and naturally melting at body temperature.', 'Uganda''s Vitellaria Nilotica tree produces a superior, rare shea butter that is naturally softer, creamier, and richer in olein than West African shea. Gently whipped with organic jojoba and sweet almond oil. Deeply hydrates dry skin, heals stretch marks, and softens hair.', 28000, 35000, 20, 60, 'PEARL-NILO-250G', TRUE, TRUE, FALSE, NULL, 'locally_processed', 'Otuke / Jinja', 'Jinja', 'active', 4.9, 63, 410, '{"Active Ingredient":"100% Ugandan Vitellaria Nilotica Butter","Net Weight":"250g","Chemicals":"Zero parabens, zero phthalates, zero mineral oils","Source Region":"Northern Uganda Shea Belt"}'::jsonb, '{"lg":["ebizigo","omuzigo"],"sw":["siagi ya shea","mafuta ya shea"],"ach":["moo yaa"]}'::jsonb, '2024-02-01T08:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-5-1', 'prod-5', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg', 'Shea Butter Jar', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-5-2', 'prod-5', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg', 'Cream Texture', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-5-1', 'prod-5', 'Scent', 'material', 'Natural Unscented', 0, 35, 'SHEA-NAT', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-5-2', 'prod-5', 'Scent', 'material', 'Vanilla & Lemongrass', 3000, 25, 'SHEA-LEM', 1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-6', 'handwoven-uganda-peace-basket-large', 'Handwoven Uganda Peace Basket (Large)', 'Kampala Crafts Collective', 'cat-3', 'sub-3-3', 'Arts & Crafts', 'Baskets', 'Iconic handwoven sweetgrass and sisal decorative basket made by women artisans.', 'Handcrafted using traditional coiled weaving techniques passed down through generations. Made from locally harvested sweetgrass, raffia, and natural vegetable dyes. Complete with a secure wall hanging loop on back, making it an exquisite center wall accent or fruit bowl.', 55000, 70000, 21, 18, 'CRAFT-BASK-LG', TRUE, FALSE, TRUE, NOW() + INTERVAL '60 hours', 'handcrafted', 'Buganda Road Craft Market', 'Kampala', 'active', 4.8, 19, 73, '{"Materials":"Sweetgrass, Sisal, Natural Dyes","Diameter":"35 cm","Artisan Collective":"Kampala Women Craft Guild","Care":"Wipe with dry microfiber cloth"}'::jsonb, '{"lg":["ekibbo","ekisero","ekikapu"],"sw":["kikapu"]}'::jsonb, '2024-02-05T12:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-6-1', 'prod-6', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg', 'Handwoven Peace Basket', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-6-2', 'prod-6', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg', 'Woven Crafts collection', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-6-1', 'prod-6', 'Pattern', 'color', 'Ugandan Crest Black & Gold', 0, 10, 'BSK-GLD', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-6-2', 'prod-6', 'Pattern', 'color', 'Forest Emerald & Cream', 0, 8, 'BSK-GRN', 1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-7', 'handcrafted-maasai-beaded-leather-sandals', 'Handcrafted Maasai Beaded Leather Sandals', 'Nile Basin Leatherworks', 'cat-9', 'sub-9-4', 'Footwear', 'Sandals', 'Durable Ugandan cowhide sandals adorned with hand-stitched colourful glass beads and recycled tire sole.', 'These sandals pair authentic East African beadwork with rugged, flexible soles cut from durable recycled rubber. Crafted with 100% genuine leather insoles that soften and mold comfortably to your feet with every step.', 48000, 65000, 26, 32, 'SAND-BEAD-UG', FALSE, TRUE, FALSE, NULL, 'handcrafted', 'Jinja Road Workshop', 'Kampala', 'active', 4.7, 31, 140, '{"Upper":"Genuine Leather & Glass Beads","Sole":"Recycled Rubber Tread","Closure":"Buckle Strap","Craftsmanship":"Hand-stitched in Uganda"}'::jsonb, '{"lg":["engatto","silipaasi","engatto z''amaliba"],"sw":["viatu","ndala","makubadhi"]}'::jsonb, '2024-02-12T16:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-7-1', 'prod-7', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg', 'Beaded Sandals', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-7-2', 'prod-7', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg', 'Footwear lifestyle', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-7-1', 'prod-7', 'Shoe Size (EU)', 'size', '38', 0, 8, 'SND-38', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-7-2', 'prod-7', 'Shoe Size (EU)', 'size', '39', 0, 10, 'SND-39', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-7-3', 'prod-7', 'Shoe Size (EU)', 'size', '41', 0, 8, 'SND-41', 2) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-7-4', 'prod-7', 'Shoe Size (EU)', 'size', '43', 0, 6, 'SND-43', 3) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-8', 'modern-kampala-kitenge-accent-linen-shirt', 'Modern Kampala Kitenge Accent Linen Shirt', 'Afrocentric Threads Uganda', 'cat-1', 'sub-1-1', 'Fashion & Clothing', 'Men''s Clothing', 'Crisp white breathable linen shirt with authentic Ugandan kitenge chest pocket and collar trim.', 'Designed for tropical elegance and comfort. Made from lightweight breathable woven linen fabric accented with vibrant Ugandan wax kitenge fabric along the collar stand, front placket, and single chest pocket.', 75000, 95000, 21, 22, 'MEN-LIN-KIT', FALSE, TRUE, FALSE, NULL, 'locally_manufactured', 'Industrial Area, Kampala', 'Kampala', 'active', 4.8, 27, 110, '{"Fabric":"70% Breathable Linen, 30% Ugandan Cotton","Trim":"Authentic Ugandan Wax Print","Fit":"Regular Tailored Fit","Origin":"Kampala, Uganda"}'::jsonb, '{"lg":["essaati"],"sw":["shati"]}'::jsonb, '2024-02-18T10:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-8-1', 'prod-8', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg', 'Men''s Linen Shirt', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-8-2', 'prod-8', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg', 'Kitenge details', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-8-1', 'prod-8', 'Size', 'size', 'M', 0, 6, 'SHIRT-M', 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-8-2', 'prod-8', 'Size', 'size', 'L', 0, 10, 'SHIRT-L', 1) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_variants (id, product_id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position) VALUES ('var-8-3', 'prod-8', 'Size', 'size', 'XL', 0, 6, 'SHIRT-XL', 2) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-9', 'solid-ugandan-mahogany-coffee-table', 'Solid Ugandan Mahogany Coffee Table', 'Kampala Crafts Collective', 'cat-6', 'sub-6-1', 'Home & Living', 'Furniture', 'Handcrafted coffee table made from sustainably harvested Ugandan mahogany with natural oil finish.', 'Constructed with traditional mortise-and-tenon joinery from solid kiln-dried Ugandan mahogany. Showcases deep, warm grain patterns protected with an eco-friendly beeswax and linseed oil rub. An heirloom furniture piece made to last lifetimes.', 320000, 390000, 18, 6, 'FURN-MAHOG-TBL', TRUE, FALSE, FALSE, NULL, 'locally_manufactured', 'Ndejje, Wakiso District', 'Wakiso', 'active', 4.9, 12, 28, '{"Wood Species":"Ugandan Khaya Mahogany","Finish":"Natural Beeswax & Linseed Oil","Dimensions":"110cm (L) x 60cm (W) x 45cm (H)","Joinery":"Mortise & Tenon","Origin":"Wakiso, Uganda"}'::jsonb, '{"lg":["emmeeza"],"sw":["meza"]}'::jsonb, '2024-01-28T15:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-9-1', 'prod-9', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg', 'Solid Wood Table', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-9-2', 'prod-9', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg', 'Living room setup', NULL, FALSE, 1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-10', 'mukwano-valley-organic-spiced-black-tea-250g', 'Mukwano Valley Organic Spiced Black Tea (250g)', 'Mount Elgon Coffee Cooperative', 'cat-4', 'sub-4-2', 'Food & Beverages', 'Tea', 'Highland black tea leaves blended with Ugandan crushed ginger, cloves, and cinnamon bark.', 'Plucked in the mist-covered foothills of Western Uganda. This full-bodied loose black tea is enriched with fragrant freshly harvested Masaka ginger, Kabale cinnamon, and aromatic cloves. Warms the senses and provides antioxidant richness.', 22000, 28000, 21, 45, 'TEA-SPICE-250G', FALSE, FALSE, TRUE, NOW() + INTERVAL '60 hours', 'locally_grown', 'Fort Portal / Kabarole', 'Kabarole', 'active', 4.8, 22, 185, '{"Type":"Spiced Highland Loose Black Tea","Weight":"250g foil-lined resealable pouch","Ingredients":"Ugandan Black Tea, Ginger, Cinnamon, Cloves","Caffeine":"Medium"}'::jsonb, '{"lg":["caayi","amajaani"],"sw":["chai","majani ya chai"],"nyn":["echai"]}'::jsonb, '2024-02-08T11:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-10-1', 'prod-10', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg', 'Black Tea Leaves', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-11', 'tales-from-the-pearl-of-africa-illustrated-anthology', 'Tales from the Pearl of Africa (Illustrated Anthology)', 'Rwenzori Pure Apiaries', 'cat-10', 'sub-10-1', 'Books & Stationery', 'Books', 'Hardcover collection of Ugandan folk legends, proverbs, and historical narratives printed in Kampala.', 'Published and printed locally in Kampala. Features 28 traditional stories from Buganda, Bunyoro, Acholi, and Busoga oral folklore, beautifully accompanied by full-colour woodcut illustrations by emerging Ugandan graphic artists.', 45000, 55000, 18, 30, 'BOOK-PEARL-UG', FALSE, FALSE, FALSE, NULL, 'locally_manufactured', 'Nasser Road, Kampala', 'Kampala', 'active', 5, 15, 62, '{"Format":"Hardcover, 220 pages","Language":"English with Luganda / Runyankole notes","Publisher":"Fountain Publishers, Kampala","ISBN":"978-9970-02-881-3"}'::jsonb, '{"lg":["ekitabo"],"sw":["kitabu"],"nyn":["ekitabo"]}'::jsonb, '2024-01-10T14:00:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-11-1', 'prod-11', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg', 'Book cover', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, slug, name, manufacturer, category_id, subcategory_id, category_name, subcategory_name, short_description, full_description, price_ugx, compare_at_price_ugx, discount_percentage, inventory_quantity, sku, is_featured, is_trending, is_flash_sale, flash_sale_end, verification_badge, production_location, district, status, rating, review_count, sales_count, specifications, local_names, created_at)
VALUES ('prod-12', 'handmade-organic-coffee-honey-scrub-soap-pack-of-3', 'Handmade Organic Coffee & Honey Scrub Soap (Pack of 3)', 'Pearl Organics Skincare', 'cat-5', 'sub-5-4', 'Beauty & Personal Care', 'Soaps', 'Exfoliating cold-processed bar soaps made with ground Arabica coffee, raw honey, and nilotica shea butter.', 'Each bar is handcrafted in small batches using traditional cold process soap-making. Real Mount Elgon ground coffee gently polishes dull skin while pure raw Rwenzori honey and cold-pressed shea butter nourish and hydrate.', 25000, 32000, 22, 40, 'SOAP-COF-3PK', FALSE, TRUE, FALSE, NULL, 'locally_processed', 'Njeru, Jinja', 'Jinja', 'active', 4.9, 36, 220, '{"Pack Quantity":"3 x 120g bars","Key Ingredients":"Mount Elgon Coffee, Wild Honey, Nilotica Shea, Coconut Oil","Free From":"Sodium Lauryl Sulfate, Synthetic Fragrances, Artificial Dyes"}'::jsonb, '{"lg":["sabbuuni"],"sw":["sabuni"]}'::jsonb, '2024-02-15T09:30:00Z')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.product_images (id, product_id, image_url, alt_text, angle, is_primary, position) VALUES ('img-12-1', 'prod-12', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg', 'Artisan Soap Bar', 'front', TRUE, 0) ON CONFLICT (id) DO NOTHING;


-- >>> supabase/migrations/20261122000004_carousel_site_images.sql
-- ============================================================================
-- MIU — Carousel slides & site images managed by the admin
-- Run after 20261122000003_seed_products.sql. Safe to re-run.
-- No image URL is written into the app: every picture comes from these tables
-- (or product_images) and lives in Supabase Storage.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- HOME CAROUSEL
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.hero_slides (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL DEFAULT '',
  subtitle TEXT NOT NULL DEFAULT '',
  badge_text TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  storage_path TEXT,                 -- set for photos the admin uploaded (deleted with the slide)
  position INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS hero_slides_touch ON public.hero_slides;
CREATE TRIGGER hero_slides_touch BEFORE UPDATE ON public.hero_slides
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- SITE IMAGES — one picture per key:
--   category:<id>, subcategory:<id>, support_avatar
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.site_images (
  key TEXT PRIMARY KEY,
  label TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  storage_path TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS site_images_touch ON public.site_images;
CREATE TRIGGER site_images_touch BEFORE UPDATE ON public.site_images
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.hero_slides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_images ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hero_slides_read" ON public.hero_slides;
CREATE POLICY "hero_slides_read" ON public.hero_slides
  FOR SELECT USING (is_active OR public.is_admin());

DROP POLICY IF EXISTS "hero_slides_admin_write" ON public.hero_slides;
CREATE POLICY "hero_slides_admin_write" ON public.hero_slides
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "site_images_read" ON public.site_images;
CREATE POLICY "site_images_read" ON public.site_images FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "site_images_admin_write" ON public.site_images;
CREATE POLICY "site_images_admin_write" ON public.site_images
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- STORAGE — site-images bucket (carousel, categories, starter photos): public read, admin write
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('site-images', 'site-images', TRUE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "site_images_public_read" ON storage.objects;
CREATE POLICY "site_images_public_read" ON storage.objects
  FOR SELECT USING (bucket_id = 'site-images');

DROP POLICY IF EXISTS "site_images_admin_insert" ON storage.objects;
CREATE POLICY "site_images_admin_insert" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'site-images' AND public.is_admin());

DROP POLICY IF EXISTS "site_images_admin_update" ON storage.objects;
CREATE POLICY "site_images_admin_update" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'site-images' AND public.is_admin());

DROP POLICY IF EXISTS "site_images_admin_delete" ON storage.objects;
CREATE POLICY "site_images_admin_delete" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'site-images' AND public.is_admin());

-- Older seeds pointed at photos bundled in the app (/images/...): move them to Storage URLs
UPDATE public.product_images
SET image_url = 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/' || substr(image_url, 9)
WHERE image_url LIKE '/images/%';

-- ---------------------------------------------------------------------------
-- STARTER CONTENT (the admin can change or delete all of it)
-- ---------------------------------------------------------------------------
-- Seed: carousel slides and category / subcategory pictures (photos live in the site-images bucket)
INSERT INTO public.hero_slides (id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active) VALUES ('00000000-0000-4000-8000-000000000001', 'Buy Uganda, Build Uganda', 'Every product here is made by Ugandans. Every purchase grows our economy.', '', '#products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg', NULL, 0, TRUE) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.hero_slides (id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active) VALUES ('00000000-0000-4000-8000-000000000002', 'Wear Uganda with Pride', 'Kitenge and modern fashion, tailored by Ugandan designers.', '', '/categories/fashion-clothing', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg', NULL, 1, TRUE) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.hero_slides (id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active) VALUES ('00000000-0000-4000-8000-000000000003', 'Made by Ugandan Hands', 'Baskets, pottery and leather from local artisans.', '', '/categories/arts-crafts', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg', NULL, 2, TRUE) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.hero_slides (id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active) VALUES ('00000000-0000-4000-8000-000000000004', 'Grown on Ugandan Soil', 'Coffee, honey and food straight from our farmers.', '', '/categories/food-beverages', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg', NULL, 3, TRUE) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.hero_slides (id, title, subtitle, badge_text, link_url, image_url, storage_path, position, is_active) VALUES ('00000000-0000-4000-8000-000000000005', 'Support Local Makers', 'Your money stays home, creating jobs for Ugandans.', '', '/categories', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg', NULL, 4, TRUE) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-1', 'Category — Fashion & Clothing', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-1-1', 'Fashion & Clothing › Men''s Clothing', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-1-2', 'Fashion & Clothing › Women''s Clothing', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-1-3', 'Fashion & Clothing › Children''s Clothing', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-1-4', 'Fashion & Clothing › Traditional Wear', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-1-5', 'Fashion & Clothing › Sportswear', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/fashion.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-2', 'Category — Bags & Accessories', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-2-1', 'Bags & Accessories › Handbags', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-2-2', 'Bags & Accessories › Backpacks', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-2-3', 'Bags & Accessories › Jewellery', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-2-4', 'Bags & Accessories › Belts', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-2-5', 'Bags & Accessories › Watches', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/bags.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-3', 'Category — Arts & Crafts', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-3-1', 'Arts & Crafts › Handmade Crafts', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-3-2', 'Arts & Crafts › Paintings', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured1.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-3-3', 'Arts & Crafts › Baskets', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-3-4', 'Arts & Crafts › Pottery', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/featured2.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-3-5', 'Arts & Crafts › Cultural Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/crafts.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-4', 'Category — Food & Beverages', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-4-1', 'Food & Beverages › Coffee', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-4-2', 'Food & Beverages › Tea', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-4-3', 'Food & Beverages › Honey', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-4-4', 'Food & Beverages › Snacks', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-4-5', 'Food & Beverages › Processed Foods', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/food.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-5', 'Category — Beauty & Personal Care', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-5-1', 'Beauty & Personal Care › Skincare', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-5-2', 'Beauty & Personal Care › Haircare', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-5-3', 'Beauty & Personal Care › Cosmetics', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-5-4', 'Beauty & Personal Care › Soaps', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-5-5', 'Beauty & Personal Care › Natural Beauty Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/beauty.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-6', 'Category — Home & Living', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-6-1', 'Home & Living › Furniture', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-6-2', 'Home & Living › Kitchenware', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-6-3', 'Home & Living › Home Decoration', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-6-4', 'Home & Living › Bedding', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-6-5', 'Home & Living › Household Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/home.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-7', 'Category — Electronics & Technology', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-7-1', 'Electronics & Technology › Electronics', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-7-2', 'Electronics & Technology › Phone Accessories', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-7-3', 'Electronics & Technology › Computer Accessories', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-7-4', 'Electronics & Technology › Gadgets', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-7-5', 'Electronics & Technology › Locally Assembled Technology', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/electronics.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-8', 'Category — Agriculture & Farm Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-8-1', 'Agriculture & Farm Products › Fresh Produce', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-8-2', 'Agriculture & Farm Products › Seeds', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-8-3', 'Agriculture & Farm Products › Agricultural Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-8-4', 'Agriculture & Farm Products › Farm Equipment', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-8-5', 'Agriculture & Farm Products › Processed Agricultural Products', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/agriculture.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-9', 'Category — Footwear', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-9-1', 'Footwear › Men''s Shoes', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-9-2', 'Footwear › Women''s Shoes', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-9-3', 'Footwear › Children''s Shoes', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-9-4', 'Footwear › Sandals', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-9-5', 'Footwear › Handmade Footwear', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/footwear.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('category:cat-10', 'Category — Books & Stationery', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-10-1', 'Books & Stationery › Books', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-10-2', 'Books & Stationery › School Supplies', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-10-3', 'Books & Stationery › Office Supplies', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-10-4', 'Books & Stationery › Art Materials', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;
INSERT INTO public.site_images (key, label, image_url) VALUES ('subcategory:sub-10-5', 'Books & Stationery › Educational Materials', 'https://fvyeuvrcpeslwauxwlxp.supabase.co/storage/v1/object/public/site-images/starter/books.jpg') ON CONFLICT (key) DO NOTHING;

-- >>> supabase/migrations/20261122000005_api_grants.sql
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

-- >>> supabase/migrations/20261122000006_message_replies.sql
-- ============================================================================
-- UG Made — Reply to a specific chat message (text or voice note)
-- Safe to re-run.
-- ============================================================================
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES public.messages(id) ON DELETE SET NULL;

-- >>> supabase/migrations/20261123000007_orders_riders_preferences.sql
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
