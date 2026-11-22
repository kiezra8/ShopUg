/** URL of a product page. Products live in the database, so one page serves every product. */
export function productHref(slug: string): string {
  return `/product?slug=${encodeURIComponent(slug)}`;
}
