// ShopUg — Product catalogue read at BUILD time (each Cloudflare deploy), for search engines:
// pre-built product pages (/products/<slug>) and the sitemap. Uses the public read-only
// Supabase API, which only returns active products to anonymous visitors.

import { Product } from "@/types/marketplace";
import { rowToProduct } from "@/lib/data/productService";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";

const SELECT =
  "*, product_images(id, image_url, storage_path, alt_text, angle, is_primary, position), product_variants(id, name, type, value, price_adjustment_ugx, inventory_quantity, sku, position)";

let cache: Promise<Product[]> | null = null;

/** Every active product (empty list if the database can't be reached — the build still succeeds) */
export function buildTimeProducts(): Promise<Product[]> {
  if (!cache) {
    cache = (async () => {
      // A brief network hiccup must not leave a deploy without product pages: try up to 3 times
      for (let attempt = 1; attempt <= 3; attempt++) {
        const list = await fetchOnce();
        if (list.length || attempt === 3) return list;
        await new Promise((r) => setTimeout(r, 2000 * attempt));
      }
      return [];
    })();
  }
  return cache;
}

async function fetchOnce(): Promise<Product[]> {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/products?select=${encodeURIComponent(SELECT)}&status=eq.active&order=updated_at.desc&limit=5000`,
      {
        headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        signal: AbortSignal.timeout(20000),
      }
    );
    if (!res.ok) return [];
    const rows = await res.json();
    if (!Array.isArray(rows)) return [];
    return rows
      .map((r) => {
        const p = rowToProduct(r);
        return { ...p, updated_at: typeof r.updated_at === "string" ? r.updated_at : undefined } as Product & { updated_at?: string };
      })
      .filter((p) => p.slug && p.status === "active");
  } catch {
    return [];
  }
}
