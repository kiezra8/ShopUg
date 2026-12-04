import { isNativeApp } from "@/lib/native";

/**
 * URL of a product page.
 * Website: the pre-built page /products/<slug> (best for Google; products added since the last
 * deploy fall back to /product?slug=… automatically via public/products/404.html).
 * Phone app: /product?slug=… — the app's bundled pages can't include products added later.
 */
export function productHref(slug: string): string {
  if (isNativeApp()) return `/product?slug=${encodeURIComponent(slug)}`;
  return `/products/${encodeURIComponent(slug)}`;
}
