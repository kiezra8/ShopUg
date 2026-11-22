// UG Made — Product catalogue in Supabase
// Tables: products, product_images, product_variants · Storage bucket: product-images
// Shoppers can read active products; only the admin can create, edit or delete (enforced by RLS).

import { createClient } from "@/lib/supabase/client";
import { Product, ProductImage, ProductVariant } from "@/types/marketplace";
import { prepareImageForUpload } from "@/lib/utils/imageFile";

const SELECT =
  "*, product_images(id, image_url, storage_path, alt_text, angle, is_primary, position), product_variants(id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position)";

type Row = Record<string, unknown> & {
  product_images?: (ProductImage & { position: number; storage_path?: string | null })[];
  product_variants?: (ProductVariant & { position: number })[];
};

const num = (v: unknown) => (v === null || v === undefined ? undefined : Number(v));

export function rowToProduct(r: Row): Product {
  const images = [...(r.product_images || [])]
    .sort((a, b) => a.position - b.position)
    .map(({ id, image_url, alt_text, angle, is_primary, storage_path }) => ({
      id,
      image_url,
      alt_text,
      angle: angle || undefined,
      is_primary,
      storage_path: storage_path || undefined,
    }));
  const variants = [...(r.product_variants || [])]
    .sort((a, b) => a.position - b.position)
    .map(({ id, name, type, value, price_adjustment_ugx, inventory_quantity, sku }) => ({
      id,
      name,
      type,
      value,
      price_adjustment_ugx,
      inventory_quantity,
      sku: sku || "",
    }));

  return {
    id: String(r.id),
    slug: String(r.slug),
    name: String(r.name),
    manufacturer: (r.manufacturer as string) || undefined,
    category_id: (r.category_id as string) || "",
    subcategory_id: (r.subcategory_id as string) || "",
    category_name: (r.category_name as string) || undefined,
    subcategory_name: (r.subcategory_name as string) || undefined,
    short_description: (r.short_description as string) || "",
    full_description: (r.full_description as string) || "",
    price_ugx: Number(r.price_ugx) || 0,
    compare_at_price_ugx: num(r.compare_at_price_ugx),
    discount_percentage: num(r.discount_percentage),
    wholesale_price_ugx: num(r.wholesale_price_ugx),
    wholesale_min_qty: num(r.wholesale_min_qty),
    inventory_quantity: Number(r.inventory_quantity) || 0,
    sku: (r.sku as string) || "",
    is_featured: Boolean(r.is_featured),
    is_trending: Boolean(r.is_trending),
    is_flash_sale: Boolean(r.is_flash_sale),
    flash_sale_end: (r.flash_sale_end as string) || undefined,
    verification_badge: (r.verification_badge as Product["verification_badge"]) || "verified_made_in_uganda",
    production_location: (r.production_location as string) || "",
    district: (r.district as string) || "",
    status: (r.status as Product["status"]) || "active",
    rating: Number(r.rating) || 0,
    review_count: Number(r.review_count) || 0,
    sales_count: Number(r.sales_count) || 0,
    images,
    variants,
    specifications: (r.specifications as Record<string, string>) || {},
    local_names: (r.local_names as Record<string, string[]>) || {},
    created_at: String(r.created_at),
  };
}

/** Products visible to the current user (shoppers: active only; admin: everything) */
export async function fetchProducts(): Promise<Product[]> {
  const { data, error } = await createClient().from("products").select(SELECT).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as Row[]).map(rowToProduct);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 90);
}

/** Create or update a product together with its images and variants (admin only) */
export async function saveProduct(product: Product): Promise<Product> {
  const supabase = createClient();
  const { images = [], variants = [], ...rest } = product;

  const row = {
    id: rest.id || undefined,
    slug: rest.slug || slugify(rest.name),
    name: rest.name,
    manufacturer: rest.manufacturer || null,
    category_id: rest.category_id || null,
    subcategory_id: rest.subcategory_id || null,
    category_name: rest.category_name || null,
    subcategory_name: rest.subcategory_name || null,
    short_description: rest.short_description,
    full_description: rest.full_description,
    price_ugx: Math.round(rest.price_ugx),
    compare_at_price_ugx: rest.compare_at_price_ugx ?? null,
    discount_percentage:
      rest.compare_at_price_ugx && rest.compare_at_price_ugx > rest.price_ugx
        ? Math.round((1 - rest.price_ugx / rest.compare_at_price_ugx) * 100)
        : null,
    wholesale_price_ugx: rest.wholesale_price_ugx ?? null,
    wholesale_min_qty: rest.wholesale_min_qty ?? null,
    inventory_quantity: Math.max(0, Math.round(rest.inventory_quantity)),
    sku: rest.sku || null,
    is_featured: rest.is_featured,
    is_trending: rest.is_trending,
    is_flash_sale: rest.is_flash_sale,
    flash_sale_end: rest.is_flash_sale && rest.flash_sale_end ? rest.flash_sale_end : null,
    verification_badge: rest.verification_badge,
    production_location: rest.production_location,
    district: rest.district,
    status: rest.status,
    rating: rest.rating,
    review_count: rest.review_count,
    sales_count: rest.sales_count,
    specifications: rest.specifications || {},
    local_names: rest.local_names || {},
  };

  const { data: saved, error } = await supabase.from("products").upsert(row).select("id").single();
  if (error) throw error;
  const productId = saved.id as string;

  // Replace images & variants with the edited lists
  const { error: delImgErr } = await supabase.from("product_images").delete().eq("product_id", productId);
  if (delImgErr) throw delImgErr;
  if (images.length) {
    const { error: imgErr } = await supabase.from("product_images").insert(
      images.map((img, i) => ({
        product_id: productId,
        image_url: img.image_url,
        storage_path: img.storage_path || null,
        alt_text: img.alt_text || rest.name,
        angle: img.angle || null,
        is_primary: i === 0,
        position: i,
      }))
    );
    if (imgErr) throw imgErr;
  }

  const { error: delVarErr } = await supabase.from("product_variants").delete().eq("product_id", productId);
  if (delVarErr) throw delVarErr;
  const cleanVariants = variants.filter((v) => v.name.trim() && v.value.trim());
  if (cleanVariants.length) {
    const { error: varErr } = await supabase.from("product_variants").insert(
      cleanVariants.map((v, i) => ({
        product_id: productId,
        name: v.name.trim(),
        type: v.type,
        value: v.value.trim(),
        price_adjustment_ugx: Math.round(v.price_adjustment_ugx || 0),
        inventory_quantity: Math.max(0, Math.round(v.inventory_quantity || 0)),
        sku: v.sku || null,
        position: i,
      }))
    );
    if (varErr) throw varErr;
  }

  const { data: full, error: readErr } = await supabase.from("products").select(SELECT).eq("id", productId).single();
  if (readErr) throw readErr;
  return rowToProduct(full as Row);
}

/** Delete a product, its rows and its uploaded photos (admin only) */
export async function deleteProduct(product: Product): Promise<void> {
  const supabase = createClient();
  const paths = (product.images || []).map((i) => i.storage_path).filter((p): p is string => Boolean(p));
  const { error } = await supabase.from("products").delete().eq("id", product.id);
  if (error) throw error;
  if (paths.length) await supabase.storage.from("product-images").remove(paths);
}

/** Upload a product photo to Storage and return its public URL + storage path (admin only) */
export async function uploadProductImage(picked: File): Promise<{ url: string; path: string }> {
  const file = await prepareImageForUpload(picked);
  const supabase = createClient();
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `products/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from("product-images").upload(path, file, { contentType: file.type });
  if (error) throw error;
  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return { url: data.publicUrl, path };
}

export async function removeProductImageFile(path: string): Promise<void> {
  await createClient().storage.from("product-images").remove([path]);
}
