import { MetadataRoute } from "next";
import { CATEGORIES } from "@/lib/data/store";
import { SITE_URL } from "@/lib/site";
import { SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabase/config";

export const dynamic = "force-static";

/** Every active product, read from the database when the site is built (each deploy refreshes it) */
type SitemapProduct = { slug: string; updated_at: string; product_images?: { image_url: string | null }[] };

async function activeProducts(): Promise<SitemapProduct[]> {
  try {
    const select = "slug,updated_at,product_images(image_url)";
    const res = await fetch(`${SUPABASE_URL}/rest/v1/products?select=${select}&status=eq.active&order=updated_at.desc&limit=5000`, {
      headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return [];
    const rows = await res.json();
    return Array.isArray(rows) ? rows.filter((r) => typeof r?.slug === "string") : [];
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, lastModified: now, changeFrequency: "daily", priority: 1.0 },
    { url: `${SITE_URL}/categories`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE_URL}/support`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE_URL}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const categoryPages: MetadataRoute.Sitemap = CATEGORIES.map((c) => ({
    url: `${SITE_URL}/categories/${c.slug}`,
    lastModified: now,
    changeFrequency: "weekly",
    priority: 0.8,
  }));

  const productPages: MetadataRoute.Sitemap = (await activeProducts()).map((p) => ({
    url: `${SITE_URL}/products/${encodeURIComponent(p.slug)}`,
    lastModified: p.updated_at ? new Date(p.updated_at) : now,
    changeFrequency: "weekly",
    priority: 0.7,
    // Product photos, so they can appear in Google Images
    images: (p.product_images || [])
      .map((i) => i.image_url)
      .filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u))
      .slice(0, 10)
      .map((u) => u.replace(/&/g, "&amp;")),
  }));

  return [...staticPages, ...categoryPages, ...productPages];
}
