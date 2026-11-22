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
