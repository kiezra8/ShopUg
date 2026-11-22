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
